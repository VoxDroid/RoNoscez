import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arr, bool, date, id, map, maybe, num, obj, oneOf, or, record, ShapeError, some, str } from '../../../src/core/schema.ts';

describe('single values', () => {
  it('lets the right type through', () => {
    expect(str('')).toBe('');
    expect(num(-1.5)).toBe(-1.5);
    expect(bool(false)).toBe(false);
    expect(id(1)).toBe(1);
    expect(date('2026-01-01T00:00:00Z')).toBe(Date.UTC(2026, 0, 1));
    expect(oneOf('a', 'b')('b')).toBe('b');
  });

  it.each([
    [str, 1, 'Expected a string at $'],
    [num, '1', 'Expected a number at $'],
    [num, Number.NaN, 'Expected a number at $'],
    [num, Number.POSITIVE_INFINITY, 'Expected a number at $'],
    [bool, 0, 'Expected true or false at $'],
    [id, 0, 'Expected an id at $'],
    [id, 1.5, 'Expected an id at $'],
    [id, -3, 'Expected an id at $'],
    [id, 2 ** 53, 'Expected an id at $'],
    [date, 'yesterday', 'Expected a date at $'],
    [date, 5, 'Expected a string at $'],
    [oneOf('a', 'b'), 'c', 'Expected a or b at $'],
    [arr(str), 'x', 'Expected a list at $'],
    [some(str), {}, 'Expected a list at $'],
    [obj({}), null, 'Expected an object at $'],
    [obj({}), [], 'Expected an object at $'],
    [obj({}), 'x', 'Expected an object at $'],
    [record(str), null, 'Expected an object at $'],
    [record(str), [], 'Expected an object at $'],
    [record(str), 1, 'Expected an object at $'],
  ])('turns away the wrong one (%#)', (parse, value, message) => {
    expect(() => parse(value)).toThrow(new ShapeError('$', message.slice(9, -5)));
  });
});

describe('lists and objects', () => {
  it('names the exact place that did not match', () => {
    const parse = obj({ list: arr(obj({ name: str })) });
    expect(() => parse({ list: [{ name: 'a' }, { name: 2 }] })).toThrow('Expected a string at $.list[1].name');
    expect(() => record(num)({ a: 1, b: 'x' })).toThrow('at $.b');
    try {
      parse({});
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ShapeError);
      expect((error as ShapeError).path).toBe('$.list');
      expect((error as ShapeError).name).toBe('ShapeError');
    }
  });

  it('some keeps the good entries of a list', () => {
    expect(some(num)([1, 'x', 2, null])).toEqual([1, 2]);
  });

  it('obj copies only the fields it knows', () => {
    expect(obj({ a: num })({ a: 1, b: 2 })).toEqual({ a: 1 });
  });

  it('obj does not read inherited values', () => {
    expect(() => obj({ toString: str })({})).toThrow('$.toString');
  });

  it('record cannot be used to change a prototype', () => {
    const value = JSON.parse('{"__proto__": {"bad": 1}, "ok": {"bad": 2}}');
    const parsed = record(record(num))(value);
    expect(Object.keys(parsed)).toEqual(['ok']);
    expect(({} as { bad?: number }).bad).toBeUndefined();
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
  });

  it('or falls back, maybe only for missing values, map changes', () => {
    expect(or(num, 7)('x')).toBe(7);
    expect(or(num, 7)(1)).toBe(1);
    expect(maybe(num)(undefined)).toBeNull();
    expect(maybe(num)(null)).toBeNull();
    expect(maybe(num)(3)).toBe(3);
    expect(() => maybe(num)('x')).toThrow(ShapeError);
    expect(map(num, String)(4)).toBe('4');
  });
});

it('only ever throws a ShapeError, whatever comes in', async () => {
  const parse = obj({ a: or(num, 0), b: some(obj({ c: str })), d: maybe(record(id)), e: date });
  await fc.assert(
    fc.property(fc.anything(), fc.anything(), (whole, part) => {
      for (const value of [whole, { a: part, b: [part, whole], d: part, e: '2026-01-01' }]) {
        try {
          const result = parse(value);
          expect(typeof result.a).toBe('number');
          expect(Array.isArray(result.b)).toBe(true);
        } catch (error) {
          expect(error).toBeInstanceOf(ShapeError);
        }
      }
    }),
  );
});
