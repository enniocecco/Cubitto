import { useColorScheme } from 'react-native';

import type { Tone } from '@/domain/status';

export type ToneColors = {
  /** Text, and the pieces on disk. */
  base: string;
  /** The pieces on their way. */
  bright: string;
  tint: string;
};

const light = {
  bg: '#F2EDE2',
  surface: '#FAF7F0',
  raised: '#FFFDF8',
  well: '#E5DEC9',
  wellSoft: '#ECE6D8',
  border: '#D2C8B4',
  borderStrong: '#B9AD95',
  /** The thicker lower edge that makes keys and cards stand out. */
  lip: '#BEB29B',
  ink: '#1B1A17',
  ink2: '#524D43',
  ink3: '#675F53',
  primary: '#1B1A17',
  primaryLip: '#0A0A08',
  onPrimary: '#FAF7F0',
  onTone: '#FAF7F0',
  pieceEmpty: '#DDD6C5',
  pieceLost: '#F4D8D4',
  pieceLostBorder: 'rgba(179, 56, 39, 0.55)',
  errorBorder: '#C48775',
  scrim: 'rgba(27, 26, 23, 0.45)',
  tones: {
    download: { base: '#195C8A', bright: '#3486BD', tint: '#DCEAF4' },
    seed: { base: '#25684A', bright: '#3D946C', tint: '#DAEBE2' },
    stall: { base: '#A0550A', bright: '#D6821F', tint: '#F6E6D2' },
    error: { base: '#B33827', bright: '#D95543', tint: '#F6DDD9' },
    pause: { base: '#666055', bright: '#666055', tint: '#E8E2D5' },
  } satisfies Record<Tone, ToneColors>,
};

export type Theme = typeof light;

const dark: Theme = {
  bg: '#171613',
  surface: '#22201C',
  raised: '#292722',
  well: '#13120F',
  wellSoft: '#1B1A16',
  border: '#38342C',
  borderStrong: '#4F4A3E',
  lip: '#0C0B09',
  ink: '#F0ECE2',
  ink2: '#B9B2A4',
  ink3: '#9C9586',
  primary: '#ECE7DC',
  primaryLip: '#B8B0A0',
  onPrimary: '#171613',
  onTone: '#171613',
  pieceEmpty: '#312E27',
  pieceLost: '#361C19',
  pieceLostBorder: 'rgba(230, 105, 89, 0.55)',
  errorBorder: '#864C40',
  scrim: 'rgba(0, 0, 0, 0.6)',
  tones: {
    download: { base: '#5DA9DC', bright: '#8AC6EE', tint: '#182936' },
    seed: { base: '#5AB789', bright: '#84D4AC', tint: '#162B21' },
    stall: { base: '#E59E42', bright: '#F4BA6B', tint: '#312312' },
    error: { base: '#E66959', bright: '#F48D80', tint: '#351A17' },
    pause: { base: '#9A9386', bright: '#9A9386', tint: '#2B2924' },
  },
};

export const themes = { light, dark };

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}
