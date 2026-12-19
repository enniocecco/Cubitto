import { StyleSheet, View } from 'react-native';

import type { Tone } from '@/domain/status';

import { Icon } from './Icon';
import { useTheme } from './theme';

export type CheckLook = 'checked' | 'partly' | 'empty' | 'done' | 'error';

/** The square next to a file. What it means is always written, or said, next to it. */
export function Check({ look }: { look: CheckLook }) {
  const theme = useTheme();
  if (look === 'empty') {
    return (
      <View style={[styles.box, { backgroundColor: theme.bg, borderColor: theme.borderStrong }]} />
    );
  }
  const tone: Tone = look === 'done' ? 'seed' : look === 'error' ? 'error' : 'download';
  const { base, tint } = theme.tones[tone];
  const isError = look === 'error';
  return (
    <View style={[styles.box, { backgroundColor: isError ? tint : base, borderColor: base }]}>
      <Icon
        name={isError ? 'alert' : look === 'partly' ? 'some' : 'tick'}
        color={isError ? base : theme.onTone}
        size={15}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 20,
    height: 20,
    borderWidth: 1.5,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
