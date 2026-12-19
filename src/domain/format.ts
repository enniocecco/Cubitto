/** How a language writes numbers and the few units that change with it. */
export type NumberStyle = {
  decimal: string;
  thousands: string;
  /** Short forms of day, hour, minute and second. */
  time: readonly [string, string, string, string];
};

/** What the app shows when there is no value, or it makes no sense. */
export const noValue = '—';

/** qBittorrent's way of saying "never". */
const endless = 8_640_000;

const units = ['B', 'kB', 'MB', 'GB', 'TB', 'PB'] as const;

export type Amount = { value: string; unit: string };

export function integer(value: number, style: NumberStyle): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, style.thousands);
}

function decimal(value: number, digits: number, style: NumberStyle): string {
  const text = value.toFixed(digits);
  return (digits > 0 ? text.replace(/\.0+$/, '') : text).replace('.', style.decimal);
}

/** Thousands, not 1024: the same units phones and disk makers use. */
function unitFor(bytes: number): number {
  let unit = 0;
  // 999.6 kB would be written as "1000 kB": from there on it is 1 MB.
  while (unit < units.length - 1 && bytes >= 999.5 * 1000 ** unit) unit++;
  return unit;
}

function inUnit(bytes: number, unit: number, style: NumberStyle): string {
  const value = bytes / 1000 ** unit;
  return decimal(value, unit >= 2 && value < 99.95 ? 1 : 0, style);
}

export function amount(bytes: number, style: NumberStyle): Amount {
  const positive = Math.max(0, bytes);
  const unit = unitFor(positive);
  return { value: inUnit(positive, unit, style), unit: units[unit] ?? 'B' };
}

export function size(bytes: number, style: NumberStyle): string {
  const { value, unit } = amount(bytes, style);
  return `${value} ${unit}`;
}

export function speed(bytesPerSecond: number, style: NumberStyle): string {
  return `${size(bytesPerSecond, style)}/s`;
}

/** "2.5 / 6.6 GB", or both units when they differ. */
export function progressOf(
  done: number,
  total: number,
  style: NumberStyle,
  separator = '/',
): string {
  const unit = unitFor(Math.max(0, total));
  const sameUnit = unitFor(Math.max(0, done)) === unit || done <= 0;
  const left = sameUnit ? inUnit(Math.max(0, done), unit, style) : size(done, style);
  return `${left} ${separator} ${size(total, style)}`;
}

/** Rounded down: 100% is only for what is finished. */
export function percent(fraction: number): number {
  return Math.floor(Math.min(1, Math.max(0, fraction)) * 100 + 1e-9);
}

export function ratio(value: number, style: NumberStyle): string {
  return value < 0 ? '∞' : value.toFixed(2).replace('.', style.decimal);
}

/** At most two units: "40 s", "8 min", "2 h 10 min", "3 d 4 h". */
export function duration(seconds: number, style: NumberStyle): string {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds >= endless) return noValue;
  const [day, hour, minute, second] = style.time;
  if (seconds < 60) return `${Math.floor(seconds)} ${second}`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} ${minute}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return pair(hours, hour, minutes % 60, minute);
  return pair(Math.floor(hours / 24), day, hours % 24, hour);
}

function pair(big: number, bigUnit: string, small: number, smallUnit: string): string {
  return small > 0 ? `${big} ${bigUnit} ${small} ${smallUnit}` : `${big} ${bigUnit}`;
}
