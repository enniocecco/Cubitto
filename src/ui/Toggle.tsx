import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { useReducedMotion } from './motion';
import { useTheme } from './theme';
import { Txt } from './Txt';

type Props = { title: string; value: boolean; onChange: (value: boolean) => void };

/** A row that is all a switch, so that there is no need to aim at it. */
export function ToggleRow({ title, value, onChange }: Props) {
  const theme = useTheme();
  const isStill = useReducedMotion();
  const [position] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.timing(position, {
      toValue: value ? 1 : 0,
      duration: isStill ? 0 : 150,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();
  }, [position, value, isStill]);

  const translateX = position.interpolate({ inputRange: [0, 1], outputRange: [0, 20] });
  const on = theme.tones.download.base;
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked: value }}
      style={styles.row}
    >
      <Txt size={13.5} weight={600} style={styles.title}>
        {title}
      </Txt>
      <View
        style={[
          styles.track,
          value
            ? { backgroundColor: on, borderColor: on }
            : { backgroundColor: theme.well, borderColor: theme.borderStrong },
        ]}
      >
        <Animated.View
          style={[
            styles.knob,
            {
              backgroundColor: theme.raised,
              borderColor: value ? 'transparent' : theme.borderStrong,
              transform: [{ translateX }],
            },
          ]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  title: { flex: 1 },
  track: {
    width: 48,
    height: 28,
    justifyContent: 'center',
    padding: 2,
    borderWidth: 1.5,
    borderRadius: 7,
  },
  knob: { width: 20, height: 20, borderWidth: 1, borderRadius: 4 },
});
