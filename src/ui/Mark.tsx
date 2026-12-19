import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { useReducedMotion } from './motion';
import { useTheme } from './theme';

type Block = 'full' | 'accent' | 'empty' | 'gap' | 'faded';

const whole: readonly Block[] = [
  'full',
  'full',
  'full',
  'full',
  'accent',
  'full',
  'full',
  'full',
  'empty',
];
const broken: readonly Block[] = [
  'faded',
  'faded',
  'gap',
  'faded',
  'accent',
  'faded',
  'gap',
  'faded',
  'faded',
];

type Props = {
  size: 'small' | 'medium' | 'large';
  /** The server does not answer. */
  hasError?: boolean;
  isBroken?: boolean;
  /** The blocks come together while something is being checked. */
  isAssembling?: boolean;
};

const measures = {
  small: { block: 17 / 3, gap: 2, radius: 1.5 },
  medium: { block: 29 / 3, gap: 2.5, radius: 1.5 },
  large: { block: 32 / 3, gap: 3, radius: 2.5 },
};

/** The app's sign: nine pieces, one arriving and one still missing. */
export function Mark({ size, hasError = false, isBroken = false, isAssembling = false }: Props) {
  const theme = useTheme();
  const { block, gap, radius } = measures[size];
  const accent = hasError || isBroken ? theme.tones.error.base : theme.tones.download.base;
  const looks = {
    full: { backgroundColor: theme.ink },
    faded: { backgroundColor: theme.borderStrong },
    accent: { backgroundColor: accent },
    empty: { borderWidth: 1.5, borderColor: theme.borderStrong },
    gap: { borderWidth: 1.5, borderColor: accent, borderStyle: 'dashed' },
  } as const;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.mark, { gap, width: block * 3 + gap * 2 }]}
    >
      {(isBroken ? broken : whole).map((kind, index) => (
        <Assembling key={index} isActive={isAssembling} delay={(index % 3) * 80}>
          <View style={[{ width: block, height: block, borderRadius: radius }, looks[kind]]} />
        </Assembling>
      ))}
    </View>
  );
}

type AssemblingProps = { isActive: boolean; delay: number; children: ReactNode };

function Assembling({ isActive, delay, children }: AssemblingProps) {
  const isStill = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const slide = (toValue: number) =>
      Animated.timing(progress, {
        toValue,
        duration: 520,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      });
    const animation =
      isActive && !isStill
        ? Animated.sequence([
            Animated.delay(delay),
            Animated.loop(Animated.sequence([slide(0), slide(1)])),
          ])
        : // Back in place from wherever it was.
          slide(1);
    animation.start();
    return () => animation.stop();
  }, [isActive, isStill, delay, progress]);

  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });
  return <Animated.View style={{ opacity, transform: [{ scale }] }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  mark: { flexDirection: 'row', flexWrap: 'wrap' },
});
