/**
 * The server's JSON is read through small tables that name the fields the app
 * uses and their type. Anything else (the home's public address, for one) is
 * dropped here and never reaches the rest of the app.
 */
type FieldTypes = { string: string; number: number; boolean: boolean };

export type Shape = Readonly<Record<string, keyof FieldTypes>>;
export type Fields<S extends Shape> = { -readonly [K in keyof S]: FieldTypes[S[K]] };

const empty: FieldTypes = { string: '', number: 0, boolean: false };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The known fields present in `raw` with the right type, and only those. */
export function readPresent<S extends Shape>(shape: S, raw: unknown): Partial<Fields<S>> {
  const found: Record<string, unknown> = {};
  if (isRecord(raw)) {
    for (const key of Object.keys(shape)) {
      if (typeof raw[key] === shape[key]) found[key] = raw[key];
    }
  }
  return found as Partial<Fields<S>>;
}

/** Every known field, with an empty value for the ones the server left out. */
export function readAll<S extends Shape>(shape: S, raw: unknown): Fields<S> {
  const all: Record<string, unknown> = {};
  for (const [key, type] of Object.entries(shape)) all[key] = empty[type];
  return { ...all, ...readPresent(shape, raw) } as Fields<S>;
}

export function readList<S extends Shape>(shape: S, raw: unknown): Fields<S>[] {
  return Array.isArray(raw) ? raw.map((item) => readAll(shape, item)) : [];
}
