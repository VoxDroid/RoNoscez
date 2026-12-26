import { expect, it } from 'vitest';
import { calendarFile } from '../../../src/core/calendar.ts';

const START = Date.parse('2026-12-27T01:00:00Z');
const event = (title: string) => ({ id: '77', title, start: START, end: START + 5_400_000 });
const lines = (title: string) => calendarFile(event(title), START - 1000).split('\r\n');

it('writes an event that every calendar can read, with its link', () => {
  expect(lines('Winter party')).toEqual([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RoNoscez//EN',
    'BEGIN:VEVENT',
    'UID:77@roblox.com',
    'DTSTAMP:20261227T005959Z',
    'DTSTART:20261227T010000Z',
    'DTEND:20261227T023000Z',
    'SUMMARY:Winter party',
    'DESCRIPTION:https://www.roblox.com/events/77',
    'URL:https://www.roblox.com/events/77',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]);
});

it('takes a title as text, so that it can never add a line of its own', () => {
  const title = 'a;b,c\\d\r\nATTENDEE:x';
  expect(lines(title)[8]).toBe('SUMMARY:a\\;b\\,c\\\\d\\nATTENDEE:x');
  expect(lines(title)).toHaveLength(14);
  // Some programs take a single one of these for a new line, too.
  expect(lines('a\rATTENDEE:x\u0000\u0007')[8]).toBe('SUMMARY:a\\nATTENDEE:x');
});

it('folds long lines by their bytes, and never inside a letter', () => {
  const title = '🎄 Weihnachtsfeier '.repeat(12);
  const file = calendarFile(event(title), START);
  for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  expect(file.replaceAll('\r\n ', '')).toContain(`SUMMARY:${title}`);
});
