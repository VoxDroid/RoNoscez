type Cell = string | number;

/**
 * A table that spreadsheet programs open. Names come from other people, and a
 * program would run a text that starts like a formula, so those get a quote in
 * front, which makes them plain text. That goes for the middle of a name too:
 * where a comma is part of numbers, Excel begins a new cell at every semicolon.
 * A face such as ;-) is no formula.
 */
export function csv(rows: readonly (readonly Cell[])[]): string {
  const cell = (value: Cell) => {
    if (typeof value === 'number') return String(value);
    const text = value.replace(/(?<=^|[;\t\r\n])(?=[\s"]*[=+\-@](?!\)))/g, "'").replace(/^(?=[\t\r])/, "'");
    return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  // Without the mark at the start, Excel reads the wrong letters.
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
