import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from './motion';
import { useTheme } from './theme';
import { Txt } from './Txt';

type Props = {
  isOpen: boolean;
  onClose: () => void;
  closeLabel: string;
  title: string;
  children: ReactNode;
};

/** A question that comes up from below. Touching outside, or going back, closes it. */
export function Sheet({ isOpen, onClose, closeLabel, title, children }: Props) {
  const theme = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const isStill = useReducedMotion();
  return (
    <Modal
      visible={isOpen}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={isStill ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <View style={[styles.screen, { paddingTop: top + 24, backgroundColor: theme.scrim }]}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.bg, borderColor: theme.borderStrong }]}
        >
          <ScrollView
            alwaysBounceVertical={false}
            contentContainerStyle={[styles.content, { paddingBottom: Math.max(16, bottom) }]}
          >
            <Txt accessibilityRole="header" size={18} weight={700} tracking={-20} leading={1.25}>
              {title}
            </Txt>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    flexShrink: 1,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  content: { gap: 12, paddingHorizontal: 16, paddingTop: 18 },
});
