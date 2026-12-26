import type { Happening } from '../api/experiences.ts';

/** "20261226T150000Z" */
const stamp = (time: number) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '');

/** What has a meaning in this kind of file is written with a backslash before it. */
const plain = (text: string) =>
  text
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/\p{Cc}/gu, '');

/** No line may be longer than 75 bytes. The rest goes on in the next one, after a space. */
function folded(line: string): string {
  const parts = [''];
  let size = 0;
  for (const letter of line) {
    const bytes = new TextEncoder().encode(letter).length;
    if (size + bytes > 73) {
      parts.push('');
      size = 0;
    }
    parts[parts.length - 1] += letter;
    size += bytes;
  }
  return parts.join('\r\n ');
}

/** An event as a file that every calendar can read. It has the link in it, because Roblox may still move the event. */
export function calendarFile({ id, title, start, end }: Happening, now: number): string {
  const link = `https://www.roblox.com/events/${id}`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RoNoscez//EN',
    'BEGIN:VEVENT',
    `UID:${id}@roblox.com`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${plain(title)}`,
    `DESCRIPTION:${plain(link)}`,
    `URL:${link}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(folded)
    .join('\r\n');
}
