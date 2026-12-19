import { Text, type TextProps, type TextStyle } from 'react-native';

import { useTheme, type Theme } from './theme';

/** One file per weight: a custom font does not have the others, and Android would fake them. */
const families = {
  500: 'Archivo_500Medium',
  600: 'Archivo_600SemiBold',
  700: 'Archivo_700Bold',
  mono: 'IBMPlexMono_500Medium',
  monoBold: 'IBMPlexMono_700Bold',
} as const;

export type Weight = keyof typeof families;

type InkName = 'ink' | 'ink2' | 'ink3';

type Props = TextProps & {
  size: number;
  weight?: Weight;
  color?: InkName | (string & {});
  /** In thousandths of the size, as designers write it. */
  tracking?: number;
  leading?: number;
};

/**
 * Text follows the size chosen in the phone's settings, up to twice as big:
 * beyond that a phone's width is not enough for two words in a row.
 */
const largest = 2;

export function fontStyle(size: number, weight: Weight = 500): TextStyle {
  return { fontFamily: families[weight], fontSize: size };
}

export function Txt({
  size,
  weight = 500,
  color = 'ink',
  tracking,
  leading,
  style,
  ...rest
}: Props) {
  const theme = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={largest}
      {...rest}
      style={[
        fontStyle(size, weight),
        { color: inkOf(theme, color), fontVariant: ['tabular-nums'] },
        tracking !== undefined && { letterSpacing: (size * tracking) / 1000 },
        leading !== undefined && { lineHeight: size * leading },
        style,
      ]}
    />
  );
}

function inkOf(theme: Theme, color: string): string {
  return color === 'ink' || color === 'ink2' || color === 'ink3' ? theme[color] : color;
}
