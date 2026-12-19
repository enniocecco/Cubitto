import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

/** Whether the phone is set to avoid movement. */
export function useReducedMotion(): boolean {
  const [isReduced, setIsReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setIsReduced);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setIsReduced);
    return () => subscription.remove();
  }, []);
  return isReduced;
}

type Opacity = Animated.AnimatedInterpolation<number>;

const phases = 3;
const steps = 8;

/** A breath from dim to full and back, starting from a different point for each phase. */
function breath(clock: Animated.Value, phase: number): Opacity {
  const points = Array.from({ length: steps + 1 }, (_, step) => step / steps);
  return clock.interpolate({
    inputRange: points,
    outputRange: points.map(
      (point) => 0.71 - 0.29 * Math.cos(2 * Math.PI * (point + phase / phases)),
    ),
  });
}

const PulseContext = createContext<readonly Opacity[] | null>(null);

/**
 * One clock for all the pieces that are arriving, however many: they breathe
 * out of step, and the work is done by the phone's graphics, not by JavaScript.
 */
export function PulseProvider({ children }: { children: ReactNode }) {
  const isStill = useReducedMotion();
  const [clock] = useState(() => new Animated.Value(0));
  const [opacities] = useState(() =>
    Array.from({ length: phases }, (_, phase) => breath(clock, phase)),
  );
  useEffect(() => {
    if (isStill) return;
    const loop = Animated.loop(
      Animated.timing(clock, {
        toValue: 1,
        duration: 1500,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [clock, isStill]);
  return (
    <PulseContext.Provider value={isStill ? null : opacities}>{children}</PulseContext.Provider>
  );
}

/** The opacity of a piece that is arriving: still at its full, without movement. */
export function usePulse(index: number): Opacity | 1 {
  return useContext(PulseContext)?.[index % phases] ?? 1;
}
