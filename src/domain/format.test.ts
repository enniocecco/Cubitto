import {
  amount,
  duration,
  integer,
  percent,
  progressOf,
  ratio,
  size,
  speed,
  type NumberStyle,
} from './format';

const en: NumberStyle = { decimal: '.', thousands: ',', time: ['d', 'h', 'min', 's'] };
const it_: NumberStyle = { decimal: ',', thousands: '.', time: ['g', 'h', 'min', 's'] };

it.each([
  [0, '0 B'],
  [999, '999 B'],
  [837_400, '837 kB'],
  [999_600, '1 MB'],
  [8_640_000, '8,6 MB'],
  [128_900_000, '129 MB'],
  [99_960_000, '100 MB'],
  [6_612_000_000, '6,6 GB'],
  [449_000_000_000, '449 GB'],
  [-5, '0 B'],
])('writes %d bytes as %s', (bytes, text) => {
  expect(size(bytes, it_)).toBe(text);
});

it('follows the language', () => {
  expect(speed(1_250_000, en)).toBe('1.3 MB/s');
  expect(integer(25_236, en)).toBe('25,236');
  expect(integer(25_236, it_)).toBe('25.236');
  expect(amount(9_400_000, it_)).toEqual({ value: '9,4', unit: 'MB' });
});

it('writes the unit once when it is the same', () => {
  expect(progressOf(349e6, 571e6, it_)).toBe('349 / 571 MB');
  expect(progressOf(950e6, 6.6e9, en)).toBe('950 MB / 6.6 GB');
  expect(progressOf(0, 6.6e9, en)).toBe('0 / 6.6 GB');
  expect(progressOf(2.5e9, 6.6e9, it_, 'di')).toBe('2,5 di 6,6 GB');
});

it('writes the whole size only at the end', () => {
  expect(progressOf(220.9e6, 221e6, en)).toBe('220 / 221 MB');
  expect(progressOf(14.69e6, 14.7e6, en)).toBe('14.6 / 14.7 MB');
  expect(progressOf(999.9e6, 1e9, en)).toBe('0.9 / 1 GB');
  expect(progressOf(221e6, 221e6, en)).toBe('221 / 221 MB');
});

it('reaches 100% only at the end', () => {
  expect(percent(0.9999)).toBe(99);
  expect(percent(1)).toBe(100);
  expect(percent(0.29)).toBe(29);
  expect(percent(0)).toBe(0);
});

it.each([
  [40, '40 s'],
  [500, '8 min'],
  [7_800, '2 h 10 min'],
  [7_200, '2 h'],
  [273_700, '3 d 4 h'],
  [8_640_000, '—'],
  [-1, '—'],
])('writes %d seconds as %s', (seconds, text) => {
  expect(duration(seconds, en)).toBe(text);
});

it('writes the ratio with two decimals', () => {
  expect(ratio(0.118, it_)).toBe('0,12');
  expect(ratio(-1, en)).toBe('∞');
});
