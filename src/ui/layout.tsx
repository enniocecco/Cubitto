import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Tone } from '@/domain/status';

import { Key } from './Key';
import { useTheme } from './theme';
import { Txt } from './Txt';

type Children = { children: ReactNode };

/** The strip at the top, which also fills the space behind the phone's status bar. */
export function TopBar({ children }: Children) {
  const theme = useTheme();
  const { top } = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.top,
        { paddingTop: top + 2, backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      {children}
    </View>
  );
}

type TitleBarProps = {
  title: string;
  icon: 'back' | 'close';
  closeLabel: string;
  onClose: () => void;
  children?: ReactNode;
};

export function TitleBar({ title, icon, closeLabel, onClose, children }: TitleBarProps) {
  return (
    <TopBar>
      <View style={styles.titleRow}>
        <Key icon={icon} label={closeLabel} onPress={onClose} />
        <Txt accessibilityRole="header" size={15} weight={700} tracking={-10} style={styles.title}>
          {title}
        </Txt>
        {children}
      </View>
    </TopBar>
  );
}

/** The strip at the bottom, within reach of the thumb and clear of the phone's own gestures. */
export function Dock({ children, style }: Children & { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  const isTyping = useKeyboardShown();
  return (
    <View
      style={[
        styles.dock,
        {
          paddingBottom: isTyping ? 9 : Math.max(12, bottom - 6),
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** With the keyboard open, what is above it is already clear of the phone's gestures. */
function useKeyboardShown(): boolean {
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    const subscriptions = [
      Keyboard.addListener('keyboardDidShow', () => setIsShown(true)),
      Keyboard.addListener('keyboardDidHide', () => setIsShown(false)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return isShown;
}

export function Card({ children, style }: Children & { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          borderBottomColor: theme.lip,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

type NoticeProps = { tone: Tone; title: string; text?: string; isAlert?: boolean };

export function Notice({ tone, title, text, isAlert = false }: NoticeProps) {
  const theme = useTheme();
  const { base, tint } = theme.tones[tone];
  return (
    <View
      accessible
      accessibilityRole={isAlert ? 'alert' : undefined}
      accessibilityLiveRegion={isAlert ? 'assertive' : 'none'}
      style={[styles.notice, { backgroundColor: tint, borderColor: base }]}
    >
      <Txt size={13.5} weight={700} leading={1.4}>
        {title}
      </Txt>
      {text !== undefined && (
        <Txt size={13} leading={1.4}>
          {text}
        </Txt>
      )}
    </View>
  );
}

export function Dot({ color }: { color: string }) {
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 14, paddingBottom: 9, borderBottomWidth: 1.5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 },
  title: { flex: 1 },
  dock: { paddingHorizontal: 14, paddingTop: 9, borderTopWidth: 1.5, gap: 8 },
  card: { borderWidth: 1.5, borderBottomWidth: 2.5, borderRadius: 10, overflow: 'hidden' },
  notice: {
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderRadius: 9,
  },
  dot: { width: 7, height: 7, borderRadius: 1.5 },
});
