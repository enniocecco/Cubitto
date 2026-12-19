import { useCallback, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

type Props = {
  children: ReactNode;
  style: StyleProp<ViewStyle>;
};

/**
 * A scrolling form that shows the field one is typing in. When the keyboard or
 * a message takes away some of its room, only Android scrolls as much as needed.
 */
export function FormScroll({ children, style }: Props) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);

  const showFocused = useCallback(() => {
    const field = TextInput.State.currentlyFocusedInput();
    frame.current?.measureInWindow((_x, top, _width, height) => {
      content.current?.measureInWindow((_contentX, contentTop) => {
        field?.measureInWindow((_fieldX, fieldTop, _fieldWidth, fieldHeight) => {
          const end = fieldTop + fieldHeight + margin;
          if (end > top + height) scroll.current?.scrollTo({ y: end - contentTop - height });
        });
      });
    });
  }, []);

  // Once it has risen: while it does, iOS scrolls on its own, and not enough.
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', showFocused);
    return () => subscription.remove();
  }, [showFocused]);

  return (
    <View ref={frame} style={styles.frame} onLayout={showFocused}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View ref={content} style={style}>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

/** Between the field and the edge of what can be seen. */
const margin = 14;

const styles = StyleSheet.create({ frame: { flex: 1 } });
