import { describe, expect, it } from 'vitest';
import { regionsOf } from '../../coverage/regions.ts';

/** One function with a range for each piece of the code. */
function ranges(code: string, ...pieces: [text: string, count: number][]) {
  return [
    {
      ranges: pieces.map(([text, count]) => {
        const startOffset = code.indexOf(text);
        return { startOffset, endOffset: startOffset + text.length, count };
      }),
    },
  ];
}

describe('regionsOf', () => {
  const code = 'const a = 1;\nif (a) {\n  b();\n} else {\n  c();\n}\n';

  it('counts every block and names the ones that did not run, with their line', () => {
    const result = regionsOf(code, ranges(code, ['b();', 3], ['{\n  c();\n}', 0]), 0);
    expect(result).toEqual({ total: 2, missed: [{ line: 4, text: '{ c(); }' }] });
  });

  it('is empty for no functions', () => {
    expect(regionsOf(code, [], 0)).toEqual({ total: 0, missed: [] });
  });

  it('adds up several functions', () => {
    const both = [...ranges(code, ['b();', 0]), ...ranges(code, ['c();', 0])];
    expect(regionsOf(code, both, 0)).toEqual({
      total: 2,
      missed: [
        { line: 3, text: 'b();' },
        { line: 5, text: 'c();' },
      ],
    });
  });

  it('skips what is left after a return: brackets, commas and spaces', () => {
    for (const rest of ['}', ' \n });', ',', ']', '']) {
      const functions = [{ ranges: [{ startOffset: 0, endOffset: rest.length, count: 0 }] }];
      expect(regionsOf(rest, functions, 0)).toEqual({ total: 0, missed: [] });
    }
  });

  it.each(['Object.defineProperty(__vite_ssr_exports__, "a", { get: () => a });', '__vite_ssr_exportName__("a", () => a);'])(
    'skips the getter that Vite adds: %s',
    (line) => {
      const built = `const a = 1;\n${line}`;
      expect(regionsOf(built, ranges(built, ['=> a', 0]), 0)).toEqual({ total: 0, missed: [] });
    },
  );

  it('takes away the wrapper in front of the code, and never reads before its start', () => {
    const functions = [{ ranges: [{ startOffset: 0, endOffset: 100 + code.length, count: 0 }] }];
    const [missed] = regionsOf(code, functions, 100).missed;
    expect(missed?.line).toBe(1);
    expect(missed?.text.startsWith('const a = 1; if (a)')).toBe(true);
    const inner = ranges(code, ['c();', 0]).map(({ ranges: all }) => ({
      ranges: all.map((range) => ({ ...range, startOffset: range.startOffset + 100, endOffset: range.endOffset + 100 })),
    }));
    expect(regionsOf(code, inner, 100).missed).toEqual([{ line: 5, text: 'c();' }]);
  });

  it('shortens a long block to 100 characters', () => {
    const long = 'x'.repeat(300);
    expect(regionsOf(long, ranges(long, [long, 0]), 0).missed[0]?.text).toBe('x'.repeat(100));
  });
});
