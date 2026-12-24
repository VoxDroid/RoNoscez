/**
 * Region coverage.
 *
 * Line and branch numbers are worked out from the syntax tree and can miss
 * things, such as the second half of `a && b` in an argument. V8 itself counts
 * every block that it runs. This takes those raw counts and insists that no
 * block in src/ was left out.
 */
export interface Range {
  startOffset: number;
  endOffset: number;
  count: number;
}

export interface FunctionCoverage {
  ranges: Range[];
}

export interface Region {
  line: number;
  text: string;
}

export interface RegionResult {
  total: number;
  missed: Region[];
}

/** V8 also reports what is left after a `return`, which can only be closing brackets. */
const isEmpty = (text: string) => /^[\s;,)}\]]*$/.test(text);

/** One line per export, added by Vite, with a getter that no test has to read. */
const isGenerated = (line: string) => /^(?:Object\.defineProperty\(__vite_ssr_exports__|__vite_ssr_exportName__\()/.test(line);

export function regionsOf(code: string, functions: readonly FunctionCoverage[], offset: number): RegionResult {
  const missed: Region[] = [];
  let total = 0;
  for (const { ranges } of functions) {
    for (const range of ranges) {
      const start = Math.max(0, range.startOffset - offset);
      const text = code.slice(start, range.endOffset - offset);
      const lines = code.slice(0, start).split('\n');
      const line = lines.length;
      if (isEmpty(text) || isGenerated(lines[line - 1] as string)) continue;
      total++;
      if (range.count === 0) missed.push({ line, text: text.replace(/\s+/g, ' ').trim().slice(0, 100) });
    }
  }
  return { total, missed };
}
