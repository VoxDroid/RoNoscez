import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { csv } from '../../../src/core/csv.ts';

describe('a table for spreadsheets', () => {
  it('has a line for each row, and quotes what needs it', () => {
    expect(
      csv([
        ['Name', 'Robux'],
        ['Hat, red', -5],
        ['Say "hi"', 0],
        ['two\nlines', 1],
        ['a;b', 2],
      ]),
    ).toBe('\uFEFFName,Robux\r\n"Hat, red",-5\r\n"Say ""hi""",0\r\n"two\nlines",1\r\n"a;b",2\r\n');
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '  =1'])('never lets a name run as a formula: %j', (name) => {
    const line = csv([[name]])
      .slice(1)
      .replace(/\r\n$/, '');
    expect(line.replace(/^"/, '')).toBe(line.startsWith('"') ? `'${name}"` : `'${name}`);
  });

  it('can always be read back', () => {
    const parse = (text: string) => {
      const rows: string[][] = [['']];
      let quoted = false;
      for (let at = 1; at < text.length; at++) {
        const row = rows.at(-1) as string[];
        const add = (letter: string | undefined) => row.push(`${row.pop()}${letter}`);
        if (text[at] === '"') {
          if (quoted && text[at + 1] === '"') add(text[++at]);
          else quoted = !quoted;
        } else if (!quoted && text[at] === ',') row.push('');
        else if (!quoted && text.startsWith('\r\n', at)) {
          rows.push(['']);
          at++;
        } else add(text[at]);
      }
      return rows.slice(0, -1);
    };
    const table = fc.array(fc.array(fc.string(), { minLength: 2, maxLength: 4 }), { minLength: 1, maxLength: 5 });
    fc.assert(
      fc.property(table, (rows) => {
        const back = parse(csv(rows)).map((row) => row.map((cell) => cell.replace(/^'/, '')));
        expect(back).toEqual(rows.map((row) => row.map((cell) => cell.replace(/^'/, ''))));
      }),
    );
  });
});
