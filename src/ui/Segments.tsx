import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from './theme';
import { Txt } from './Txt';

export type Segment<V extends string> = {
  value: V;
  title: string;
  count?: number;
  /** A small square that calls attention, in the colour of problems. */
  hasDot?: boolean;
};

type Props<V extends string> = {
  segments: readonly Segment<V>[];
  value: V;
  onChange: (value: V) => void;
  label: string;
  isMono?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Keys in a tray, one of them raised. */
export function Segments<V extends string>({
  segments,
  value,
  onChange,
  label,
  isMono = false,
  style,
}: Props<V>) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.tray, { backgroundColor: theme.well, borderColor: theme.border }, style]}
    >
      {segments.map((segment) => {
        const isSelected = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            onPress={() => onChange(segment.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            accessibilityLabel={
              segment.count === undefined ? segment.title : `${segment.title}, ${segment.count}`
            }
            style={[
              styles.segment,
              isSelected && {
                backgroundColor: theme.surface,
                borderColor: theme.borderStrong,
                borderBottomColor: theme.lip,
                borderBottomWidth: 2,
              },
            ]}
          >
            {segment.hasDot && (
              <View style={[styles.dot, { backgroundColor: theme.tones.error.base }]} />
            )}
            <Txt
              size={isMono ? 12 : 12.5}
              weight={isMono ? 'monoBold' : 600}
              color={isSelected ? 'ink' : 'ink2'}
              style={styles.title}
            >
              {segment.title}
            </Txt>
            {segment.count !== undefined && (
              <Txt size={12.5} weight={700} color={isSelected ? 'ink' : 'ink3'}>
                {segment.count}
              </Txt>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tray: { flexDirection: 'row', gap: 3, padding: 3, borderWidth: 1.5, borderRadius: 10 },
  segment: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 40,
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: 7,
  },
  dot: { width: 7, height: 7, borderRadius: 1.5 },
  title: { flexShrink: 1, textAlign: 'center' },
});
