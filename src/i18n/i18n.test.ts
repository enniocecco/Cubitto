import { ageOf, stringsFor, type Strings } from './index';

const en = stringsFor('en');
const it_ = stringsFor('it');

it('speaks Italian to who uses the phone in Italian, English to everyone else', () => {
  expect(it_.list.active).toBe('Attivi');
  expect(stringsFor('de')).toBe(en);
  expect(stringsFor(null)).toBe(en);
});

/** Every sentence, with those that need a value already filled in. */
function sentences(part: unknown, path = ''): [string, string][] {
  if (typeof part === 'string') return [[path, part]];
  if (typeof part === 'function') {
    return sentences((part as (...values: unknown[]) => unknown)(3, 'X'), `${path}()`);
  }
  return Object.entries(part as object).flatMap(([key, value]) =>
    sentences(value, path ? `${path}.${key}` : key),
  );
}

it('has nothing empty, and nothing left in English', () => {
  const english = new Map(sentences(en));
  const same = sentences(it_).filter(([path, text]) => {
    expect(text.trim()).not.toBe('');
    return english.get(path) === text;
  });
  // Words that are the same in both languages, names and numbers.
  expect(same.map(([path]) => path)).toMatchInlineSnapshot(`
   [
     "numbers.time.1",
     "numbers.time.2",
     "numbers.time.3",
     "list.server()",
     "list.max",
     "actions.of()",
     "detail.stats.server",
     "files.group()",
     "connect.hostPlaceholder",
     "connect.passwordField",
     "offline.checkPort.after",
     "offline.checkHost.after",
   ]
  `);
});

it.each<[number, string, string]>([
  [2, 'just now', 'adesso'],
  [30, '30 s ago', '30 s fa'],
  [59 * 60, '59 min ago', '59 min fa'],
  [5 * 3600, '5 h ago', '5 h fa'],
  [24 * 3600, '1 day ago', '1 giorno fa'],
  [50 * 3600, '2 days ago', '2 giorni fa'],
])('tells how long ago: %d s', (elapsed, english, italian) => {
  const age = (strings: Strings) => ageOf(1_000, 1_000 + elapsed * 1000, strings);
  expect(age(en)).toBe(english);
  expect(age(it_)).toBe(italian);
});
