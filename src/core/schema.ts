/**
 * A very small validator for data that comes from outside: API responses,
 * storage and imported files. Every parser either returns a typed value or
 * throws a ShapeError that names the path that did not match.
 */
export type Parser<T> = (value: unknown, path?: string) => T;
export type Infer<P> = P extends Parser<infer T> ? T : never;

export class ShapeError extends Error {
  override name = 'ShapeError';
  readonly path: string;

  constructor(path: string, expected: string) {
    super(`Expected ${expected} at ${path}`);
    this.path = path;
  }
}

const ROOT = '$';

export const str: Parser<string> = (value, path = ROOT) => {
  if (typeof value !== 'string') throw new ShapeError(path, 'a string');
  return value;
};

export const num: Parser<number> = (value, path = ROOT) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new ShapeError(path, 'a number');
  return value;
};

/** An id: a positive whole number that JavaScript can hold exactly. */
export const id: Parser<number> = (value, path = ROOT) => {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new ShapeError(path, 'an id');
  return value as number;
};

export const bool: Parser<boolean> = (value, path = ROOT) => {
  if (typeof value !== 'boolean') throw new ShapeError(path, 'true or false');
  return value;
};

/** An ISO date string, returned as epoch milliseconds. */
export const date: Parser<number> = (value, path = ROOT) => {
  const time = Date.parse(str(value, path));
  if (Number.isNaN(time)) throw new ShapeError(path, 'a date');
  return time;
};

export function arr<T>(item: Parser<T>): Parser<T[]> {
  return (value, path = ROOT) => {
    if (!Array.isArray(value)) throw new ShapeError(path, 'a list');
    return value.map((entry, index) => item(entry, `${path}[${index}]`));
  };
}

/** Like `arr`, but drops entries that do not match instead of failing. */
export function some<T>(item: Parser<T>): Parser<T[]> {
  return (value, path = ROOT) => {
    if (!Array.isArray(value)) throw new ShapeError(path, 'a list');
    return value.flatMap((entry, index) => {
      try {
        return [item(entry, `${path}[${index}]`)];
      } catch {
        return [];
      }
    });
  };
}

type Fields = Record<string, Parser<unknown>>;
type Shape<F extends Fields> = { [K in keyof F]: Infer<F[K]> };

export function obj<F extends Fields>(fields: F): Parser<Shape<F>> {
  const entries = Object.entries(fields);
  return (value, path = ROOT) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new ShapeError(path, 'an object');
    }
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, parse] of entries) {
      out[key] = parse(Object.hasOwn(source, key) ? source[key] : undefined, `${path}.${key}`);
    }
    return out as Shape<F>;
  };
}

/** A map with unknown keys. `__proto__` is skipped so that it cannot be set. */
export function record<T>(item: Parser<T>): Parser<Record<string, T>> {
  return (value, path = ROOT) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new ShapeError(path, 'an object');
    }
    const out: Record<string, T> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key !== '__proto__') out[key] = item(entry, `${path}.${key}`);
    }
    return out;
  };
}

/** Uses the fallback when the value is missing, null or does not match. */
export function or<T, F>(parse: Parser<T>, fallback: F): Parser<T | F> {
  return (value, path = ROOT) => {
    try {
      return parse(value, path);
    } catch {
      return fallback;
    }
  };
}

/** Missing and null both become null. Anything else has to match. */
export function maybe<T>(parse: Parser<T>): Parser<T | null> {
  return (value, path = ROOT) => (value === undefined || value === null ? null : parse(value, path));
}

export function oneOf<const T extends string>(...options: T[]): Parser<T> {
  return (value, path = ROOT) => {
    if (!options.includes(value as T)) throw new ShapeError(path, options.join(' or '));
    return value as T;
  };
}

/** Changes a parsed value into another one. */
export function map<A, B>(parse: Parser<A>, change: (value: A) => B): Parser<B> {
  return (value, path = ROOT) => change(parse(value, path));
}
