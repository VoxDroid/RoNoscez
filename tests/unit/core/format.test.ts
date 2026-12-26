import { describe, expect, it, vi } from 'vitest';
import {
  ago,
  day,
  duration,
  full,
  moment,
  money,
  monthDay,
  monthOf,
  percent,
  short,
  shortMonth,
  wholeDay,
} from '../../../src/core/format.ts';

const NOW = Date.UTC(2026, 11, 24, 12);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('numbers', () => {
  it('writes them in full, short and as a share', () => {
    expect(full(1234567)).toBe('1,234,567');
    expect(short(999)).toBe('999');
    expect(short(12_345_678)).toBe('12.3M');
    expect(percent(0.865, 1)).toBe('86.5%');
    expect(percent(0.865)).toBe('87%');
  });

  it('follows the language of the browser when the texts are in it too', () => {
    const texts = chrome.i18n.getMessage;
    vi.spyOn(chrome.i18n, 'getUILanguage').mockReturnValue('de-DE');
    vi.spyOn(chrome.i18n, 'getMessage').mockImplementation((key, values) =>
      key === 'language' ? 'de' : texts(key, values as string[]),
    );
    expect(full(1234567)).toBe('1.234.567');
    expect(short(12_345_678)).toBe('12,3\u00a0Mio.');
  });

  it('writes numbers the English way next to English texts', () => {
    vi.spyOn(chrome.i18n, 'getUILanguage').mockReturnValue('de-DE');
    expect(full(1234567)).toBe('1,234,567');
    expect(short(12_345_678)).toBe('12.3M');
  });

  it('shortens like Roblox in every kind of English', () => {
    vi.spyOn(chrome.i18n, 'getUILanguage').mockReturnValue('en-GB');
    expect(short(12_345_678)).toBe('12.3M');
  });
});

describe('money', () => {
  it('has as many digits after the point as asked for, no more and no fewer', () => {
    expect(money(2.5, 2)).toBe('2.50');
    expect(money(1234.567, 2)).toBe('1,234.57');
    expect(money(1234.567, 0)).toBe('1,235');
  });

  it('is written the way of the language', () => {
    const texts = chrome.i18n.getMessage;
    vi.spyOn(chrome.i18n, 'getUILanguage').mockReturnValue('de-DE');
    vi.spyOn(chrome.i18n, 'getMessage').mockImplementation((key, values) =>
      key === 'language' ? 'de' : texts(key, values as string[]),
    );
    expect(money(1234.5, 2)).toBe('1.234,50');
  });
});

describe('duration', () => {
  it.each([
    [1, '1 min'],
    [59.4, '59 min'],
    [59.6, '1 hr'],
    [60, '1 hr'],
    [200, '3 hr 20 min'],
    [6000, '100 hr'],
  ])('%d minutes', (minutes, text) => {
    expect(duration(minutes)).toBe(text);
  });
});

describe('time', () => {
  it('writes days and moments', () => {
    expect(day(NOW)).toBe('Dec 24, 2026');
    expect(moment(NOW)).toMatch(/^Thursday, December 24, 2026 at \d/);
  });

  it('writes months, in full with their year and short on their own', () => {
    expect(monthOf(NOW)).toBe('December 2026');
    expect(shortMonth(NOW)).toBe('Dec');
  });

  it.each([
    [0, 'just now'],
    [5 * MINUTE, '5 minutes ago'],
    [3 * HOUR, '3 hours ago'],
    [DAY, 'yesterday'],
    [13 * DAY, '13 days ago'],
    [21 * DAY, '3 weeks ago'],
    // Hours are rounded. Longer times are cut: nearly three months are two so far.
    [2.7 * HOUR, '3 hours ago'],
    [20 * DAY, '2 weeks ago'],
    [89 * DAY, '2 months ago'],
    [92 * DAY, '3 months ago'],
    [729 * DAY, '23 months ago'],
    [3650 * DAY, '9 years ago'],
    [11.5 * 365.25 * DAY, '11 years ago'],
    [-11.5 * 365.25 * DAY, 'in 11 years'],
    [-DAY, 'tomorrow'],
  ])('%d ms ago', (distance, text) => {
    expect(ago(NOW - distance, NOW)).toBe(text);
  });

  // Made where the computer is, so that this holds in every time zone.
  const at = (date: number, hour: number) => new Date(2026, 0, date, hour).getTime();

  it.each([
    ['late the day before yesterday', at(8, 23), at(10, 1), '2 days ago'],
    ['early yesterday', at(9, 1), at(10, 23), 'yesterday'],
    ['early the day after tomorrow', at(12, 1), at(10, 23), 'in 2 days'],
  ])('counts days by the calendar: %s', (_, time, now, text) => {
    expect(ago(time, now)).toBe(text);
  });

  it('leaves out the year of a date that is close, and not of one that is far off', () => {
    const day = 24 * 60 * 60_000;
    expect(monthDay(NOW, NOW)).toBe('Dec 24');
    expect(monthDay(NOW + 40 * day, NOW)).toBe('Feb 2');
    expect(monthDay(NOW - 301 * day, NOW)).toBe('Feb 26, 2026');
    vi.spyOn(Date, 'now').mockReturnValue(NOW + 400 * day);
    expect(monthDay(NOW)).toBe('Dec 24, 2026');
  });

  it('counts from now', () => {
    expect(ago(Date.now() - 2 * HOUR)).toBe('2 hours ago');
  });
});

it('names a whole day by its date in UTC, wherever the reader is', () => {
  expect(wholeDay(Date.parse('2026-12-23T00:00:00Z'))).toBe('Dec 23, 2026');
  expect(wholeDay(Date.parse('2026-12-23T23:59:59Z'))).toBe('Dec 23, 2026');
});
