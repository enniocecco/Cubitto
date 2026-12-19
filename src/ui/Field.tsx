import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from './theme';
import { fontStyle, Txt } from './Txt';

/** To pass the keyboard from one field to the next. */
export type FieldHandle = ComponentRef<typeof TextInput>;

type Props = Omit<TextInputProps, 'style'> & {
  ref?: Ref<FieldHandle>;
  /** Read by the screen reader; `title`, if any, is also written above. */
  label: string;
  title?: string;
  /** A key next to the field. */
  children?: ReactNode;
};

/** A field for something a computer reads: fixed-width letters, no corrections by the phone. */
export function Field({ label, title, children, onFocus, onBlur, ...rest }: Props) {
  const theme = useTheme();
  const [hasFocus, setHasFocus] = useState(false);
  return (
    <View style={styles.field}>
      {title !== undefined && <FieldTitle>{title}</FieldTitle>}
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          maxFontSizeMultiplier={2}
          placeholderTextColor={theme.ink3}
          selectionColor={theme.tones.download.base}
          cursorColor={theme.tones.download.base}
          {...rest}
          onFocus={(event) => {
            setHasFocus(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setHasFocus(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            fontStyle(13, 'mono'),
            {
              color: theme.ink,
              backgroundColor: hasFocus ? theme.surface : theme.wellSoft,
              borderColor: hasFocus ? theme.tones.download.base : theme.borderStrong,
            },
          ]}
        />
        {children}
      </View>
    </View>
  );
}

export function FieldTitle({ children }: { children: string }) {
  return (
    <Txt
      size={12}
      weight={700}
      color="ink2"
      // The field says it already.
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {children}
    </Txt>
  );
}

const styles = StyleSheet.create({
  field: { gap: 5 },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  input: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1.5,
    borderRadius: 9,
  },
});
