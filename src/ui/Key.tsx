import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type AccessibilityProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { Tone } from '@/domain/status';

import { Icon, type IconName } from './Icon';
import { useTheme, type Theme } from './theme';
import { Txt } from './Txt';

type Look = 'plain' | 'sunken' | 'primary' | Tone;

type Props = {
  onPress: () => void;
  /** What the key says. Without it there must be an `icon` and a `label`. */
  title?: string;
  icon?: IconName;
  /** For the screen reader, when the title is not enough. */
  label?: string;
  hint?: string;
  look?: Look;
  size?: 'medium' | 'large';
  disabled?: boolean;
  isBusy?: boolean;
  /** For the keys that stay pressed. */
  isOn?: boolean;
  role?: AccessibilityProps['accessibilityRole'];
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/** A key that goes down when pressed, with its thick lower edge. */
export function Key({
  onPress,
  title,
  icon,
  label,
  hint,
  look = 'plain',
  size = 'medium',
  disabled = false,
  isBusy = false,
  isOn,
  role = 'button',
  style,
  children,
}: Props) {
  const theme = useTheme();
  const colors = colorsOf(theme, look);
  const isOff = disabled || isBusy;
  return (
    <Pressable
      onPress={onPress}
      disabled={isOff}
      accessibilityRole={role}
      accessibilityLabel={label ?? title}
      accessibilityHint={hint}
      accessibilityState={{
        disabled: isOff,
        busy: isBusy,
        ...(isOn !== undefined && { checked: isOn }),
      }}
      style={[styles.target, style]}
    >
      {({ pressed }) => (
        <View
          // Faded as a whole: otherwise on Android the border shows over the background.
          needsOffscreenAlphaCompositing={isOff}
          style={[
            styles.key,
            size === 'large' && styles.large,
            !title && !children && styles.square,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderBottomColor: colors.lip,
            },
            pressed && styles.pressed,
            isOff && styles.off,
          ]}
        >
          {icon && <Icon name={icon} color={colors.text} size={title ? 15 : 18} />}
          {title && (
            <Txt
              size={size === 'large' ? 15 : 14}
              weight={size === 'large' ? 700 : 600}
              color={colors.text}
              style={styles.title}
            >
              {title}
            </Txt>
          )}
          {children}
        </View>
      )}
    </Pressable>
  );
}

function colorsOf(theme: Theme, look: Look) {
  if (look === 'plain' || look === 'sunken') {
    return {
      background: look === 'plain' ? theme.surface : theme.wellSoft,
      border: theme.borderStrong,
      lip: theme.lip,
      text: theme.ink,
    };
  }
  if (look === 'primary') {
    return {
      background: theme.primary,
      border: theme.primary,
      lip: theme.primaryLip,
      text: theme.onPrimary,
    };
  }
  const { base, tint } = theme.tones[look];
  return { background: tint, border: base, lip: base, text: base };
}

const styles = StyleSheet.create({
  target: { minWidth: 44, minHeight: 44 },
  key: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderRadius: 9,
  },
  large: { minHeight: 52 },
  square: { paddingHorizontal: 0 },
  // The lower edge gets thinner by as much as the key goes down, so nothing below moves.
  pressed: { transform: [{ translateY: 1.5 }], borderBottomWidth: 1.5, marginBottom: 1.5 },
  off: { opacity: 0.55 },
  title: { flexShrink: 1, textAlign: 'center' },
});
