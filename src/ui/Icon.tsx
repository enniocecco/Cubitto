import Svg, { Path, Rect } from 'react-native-svg';

/** Square-cut strokes on a grid of 20, drawn for this app. */
const paths = {
  pause: 'M7.2 5v10M12.8 5v10',
  play: 'M7 5.2L15 10l-8 4.8z',
  check: 'M15.5 10a5.5 5.5 0 1 1-1.6-3.9M15.5 4.5v3.8h-3.8',
  retry: 'M16 10a6 6 0 1 1-1.7-4.2M16 4v4h-4',
  plus: 'M10 4v12M4 10h12',
  back: 'M12.5 4.5L7 10l5.5 5.5',
  close: 'M5 5l10 10M15 5L5 15',
  trash: 'M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10',
  gauge: 'M4 13.5a6.5 6.5 0 1 1 12 0M10 12.5l3.8-4.5',
  document: 'M6 3h6l4 4v10H4V3h2zM12 3v4h4M10 14V9M7.5 11.5L10 9l2.5 2.5',
  eye: 'M2.5 10s3-5 7.5-5 7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5z',
  tick: 'M4.5 10.5L8.2 14L15.5 6.5',
  some: 'M5 10h10',
  alert: 'M10 6v5M10 14h.01',
  down: 'M5 7.5L10 12.5L15 7.5',
} as const;

export type IconName = keyof typeof paths;

type Props = { name: IconName; color: string; size?: number };

export function Icon({ name, color, size = 18 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <Path
        d={paths[name]}
        stroke={color}
        strokeWidth={name === 'play' ? 1.4 : 1.9}
        strokeLinecap="square"
        strokeLinejoin="miter"
        fill={name === 'play' ? color : 'none'}
      />
      {name === 'gauge' && <Rect x={8.8} y={12.2} width={2.4} height={2.4} fill={color} />}
      {name === 'eye' && (
        <Rect x={8.5} y={8.5} width={3} height={3} stroke={color} strokeWidth={1.9} />
      )}
    </Svg>
  );
}
