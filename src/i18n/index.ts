import { useLocales } from 'expo-localization';

import { en, type Strings } from './en';
import { it } from './it';

export type { Strings };

/** Italian for who uses the phone in Italian, English for everyone else. */
export function stringsFor(language: string | null | undefined): Strings {
  return language === 'it' ? it : en;
}

export function useStrings(): Strings {
  return stringsFor(useLocales()[0]?.languageCode);
}

/** "12 min ago", from a moment in milliseconds. */
export function ageOf(then: number, now: number, strings: Strings): string {
  const seconds = Math.max(0, Math.floor((now - then) / 1000));
  if (seconds < 5) return strings.age.now;
  if (seconds < 60) return strings.age.seconds(seconds);
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return strings.age.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? strings.age.hours(hours) : strings.age.days(Math.floor(hours / 24));
}
