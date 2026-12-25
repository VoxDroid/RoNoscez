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
    expect(line.replace(/^"/, '')).toMatch(/^'/);
    expect(line.replaceAll(/['"]/g, '')).toBe(name);
  });

  it('never lets the middle of a name run as one, where a semicolon begins a new cell', () => {
    expect(csv([[';=1+1;', 5]])).toBe(`\uFEFF";'=1+1;",5\r\n`);
    expect(csv([['a;\t@x\n+1;b-c']])).toBe(`\uFEFF"a;'\t'@x\n'+1;b-c"\r\n`);
    // Whichever sign it is cut at, no piece starts like a formula.
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom('=', '+', '-', '@', ';', '\t', '\r', '\n', ' ', 'a', '"', ',') }), (name) => {
        const [line = ''] = [csv([[name]]).slice(1, -2)];
        const text = line.startsWith('"') ? line.slice(1, -1).replaceAll('""', '"') : line;
        expect(text.split(/[;\t\r\n]/).some((piece) => /^\s*[=+\-@]/.test(piece))).toBe(false);
      }),
    );
  });

  it('puts a guard in front of a line that begins with a tab or a return', () => {
    expect(csv([['\tName', '\rName']])).toBe('\uFEFF\'\tName,"\'\rName"\r\n');
  });

  it('leaves a face alone', () => {
    expect(csv([['Shades ;-)', 1]])).toBe('\uFEFF"Shades ;-)",1\r\n');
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
        const plain = (all: string[][]) => all.map((row) => row.map((cell) => cell.replaceAll("'", '')));
        expect(plain(parse(csv(rows)))).toEqual(plain(rows));
      }),
    );
  });
});
