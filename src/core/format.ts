const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function locale(): string {
  return chrome.i18n.getUILanguage();
}

export function full(value: number): string {
  return value.toLocaleString(locale());
}

/** 12,345,678 becomes 12.3M. */
export function short(value: number): string {
  // British English writes "12m", and Roblox writes "12M" for everyone.
  const language = locale().startsWith('en') ? 'en-US' : locale();
  return value.toLocaleString(language, { notation: 'compact', maximumFractionDigits: 1 });
}

/** Takes a share between 0 and 1. */
export function percent(share: number, digits = 0): string {
  return share.toLocaleString(locale(), { style: 'percent', maximumFractionDigits: digits });
}

export function day(time: number): string {
  return new Date(time).toLocaleDateString(locale(), { dateStyle: 'medium' });
}

export function moment(time: number): string {
  return new Date(time).toLocaleString(locale(), { dateStyle: 'full', timeStyle: 'short' });
}

const STEPS: [limit: number, size: number, unit: Intl.RelativeTimeFormatUnit][] = [
  [HOUR, MINUTE, 'minute'],
  [DAY, HOUR, 'hour'],
  [14 * DAY, DAY, 'day'],
  [60 * DAY, 7 * DAY, 'week'],
  [730 * DAY, 30.44 * DAY, 'month'],
  [Number.POSITIVE_INFINITY, 365.25 * DAY, 'year'],
];

/** "3 days ago". */
export function ago(time: number, now = Date.now()): string {
  const distance = time - now;
  const [, size, unit] = STEPS.find(([limit]) => Math.abs(distance) < limit) as (typeof STEPS)[number];
  return new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(Math.round(distance / size), unit);
}
