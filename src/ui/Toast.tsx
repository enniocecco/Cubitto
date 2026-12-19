import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from './theme';
import { Txt } from './Txt';

type Show = (message: string) => void;

const ToastContext = createContext<Show>(() => {});

const lasts = 2_100;

export function useToast(): Show {
  return useContext(ToastContext);
}

/** A line that confirms what was done and goes away by itself. The screen reader says it too. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState('');
  const [presence] = useState(() => new Animated.Value(0));
  const hiding = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback<Show>(
    (text) => {
      setMessage(text);
      AccessibilityInfo.announceForAccessibility(text);
      const slide = (toValue: number) =>
        Animated.timing(presence, { toValue, duration: 180, useNativeDriver: true }).start();
      slide(1);
      clearTimeout(hiding.current);
      hiding.current = setTimeout(() => slide(0), lasts);
    },
    [presence],
  );

  const translateY = presence.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  return (
    <ToastContext value={show}>
      <View style={styles.fill}>
        {children}
        <Animated.View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.toast,
            { backgroundColor: theme.primary, bottom: insets.bottom + 74 },
            { opacity: presence, transform: [{ translateY }] },
          ]}
        >
          <Txt size={13} weight={600} color={theme.onPrimary} numberOfLines={2}>
            {message}
          </Txt>
        </Animated.View>
      </View>
    </ToastContext>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  toast: {
    position: 'absolute',
    left: 14,
    right: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 9,
    pointerEvents: 'none',
  },
});
