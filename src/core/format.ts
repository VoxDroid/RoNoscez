import { language, t } from './i18n.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function full(value: number): string {
  return value.toLocaleString(language());
}

/** 12,345,678 becomes 12.3M. */
export function short(value: number): string {
  // British English writes "12m", and Roblox writes "12M" for everyone.
  const locale = language().startsWith('en') ? 'en-US' : language();
  return value.toLocaleString(locale, { notation: 'compact', maximumFractionDigits: 1 });
}

/** Takes a share between 0 and 1. */
export function percent(share: number, digits = 0): string {
  return share.toLocaleString(language(), { style: 'percent', maximumFractionDigits: digits });
}

/** 200 minutes become "3 hr 20 min". */
export function duration(minutes: number): string {
  const part = (value: number, unit: 'hour' | 'minute') =>
    value.toLocaleString(language(), { style: 'unit', unit, unitDisplay: 'short' });
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return part(rest, 'minute');
  return rest === 0 ? part(hours, 'hour') : `${part(hours, 'hour')} ${part(rest, 'minute')}`;
}

/** An amount of money, without a sign for the currency. */
export function money(value: number, digits: number): string {
  return value.toLocaleString(language(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function day(time: number): string {
  return new Date(time).toLocaleDateString(language(), { dateStyle: 'medium' });
}

/** "Jan 16", for a date that is close. One that is far off needs its year. */
export function monthDay(time: number, now = Date.now()): string {
  const year = Math.abs(time - now) > 300 * DAY ? 'numeric' : undefined;
  return new Date(time).toLocaleDateString(language(), { day: 'numeric', month: 'short', year });
}

/** "December 2026". */
export function monthOf(time: number): string {
  return new Date(time).toLocaleDateString(language(), { month: 'long', year: 'numeric' });
}

/** "Dec". */
export function shortMonth(time: number): string {
  return new Date(time).toLocaleDateString(language(), { month: 'short' });
}

/** For a whole day, which Roblox writes as midnight in UTC. Elsewhere that can be another date. */
export function wholeDay(time: number): string {
  return new Date(time).toLocaleDateString(language(), { dateStyle: 'medium', timeZone: 'UTC' });
}

export function moment(time: number): string {
  return new Date(time).toLocaleString(language(), { dateStyle: 'full', timeStyle: 'short' });
}

const STEPS: [limit: number, size: number, unit: Intl.RelativeTimeFormatUnit][] = [
  [HOUR, MINUTE, 'minute'],
  [DAY, HOUR, 'hour'],
  [14 * DAY, DAY, 'day'],
  [60 * DAY, 7 * DAY, 'week'],
  [730 * DAY, 30.44 * DAY, 'month'],
  [Number.POSITIVE_INFINITY, 365.25 * DAY, 'year'],
];

/** Counts the days where the computer is, also those with 23 or 25 hours. */
function dayNumber(time: number): number {
  const date = new Date(time);
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
}

/** "3 days ago". */
export function ago(time: number, now = Date.now()): string {
  const distance = time - now;
  if (Math.abs(distance) < MINUTE / 2) return t('justNow');
  const [, size, unit] = STEPS.find(([limit]) => Math.abs(distance) < limit) as (typeof STEPS)[number];
  // Words like "yesterday" are about the calendar, not about hours. Eleven and a half years are not twelve yet.
  const steps =
    unit === 'day' ? dayNumber(time) - dayNumber(now) : size < DAY ? Math.round(distance / size) : Math.trunc(distance / size);
  return new Intl.RelativeTimeFormat(language(), { numeric: 'auto' }).format(steps, unit);
}
