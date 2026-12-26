import { full, money, wholeDay } from './format.ts';
import { language, t } from './i18n.ts';
import { RATES, RATES_DAY } from './rates.ts';

/** What a thousand Robux cost somebody, as they wrote it. */
interface Rate {
  before: string;
  after: string;
  amount: number;
  /** Digits after the point. */
  digits: number;
}

/** Currencies of which one has a thousand parts, by the names that people write. */
const THOUSANDTHS = /(?<!\p{L})(?:KWD|KD|BHD|BD|OMR|JOD|JD|TND|DT|IQD|LYD|LD)(?!\p{L})/iu;

/** Digits and signs of other scripts as those that we count with. Every one stays one character long. */
const plain = (text: string) =>
  text
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[\u0966-\u096f]/g, (digit) => String(digit.charCodeAt(0) - 0x966))
    .replaceAll('\u066b', '.')
    .replaceAll('\u066c', ',');

/** Reads something like "₱699", "9.99 €" or "PHP 1,234.50". Null when there is no amount in it. */
export function readRate(text: string): Rate | null {
  const written = plain(text);
  // A point right after letters belongs to them, as in "Rs.50".
  const [found] = /(?<!\p{L})[.,]\d[\d.,'’\s]*|\d[\d.,'’\s]*/u.exec(written) ?? [];
  if (!found) return null;
  const number = found.trim();
  const parts = THOUSANDTHS.test(written) ? 3 : 2;
  // The last point or comma starts the cents, if few enough digits follow or nothing is before it. All others only group
  // the thousands.
  const [, whole = number, cents = ''] = /^(.*)[.,](\d+)$/.exec(number) ?? [];
  const split = cents.length > 0 && (cents.length <= parts || /^0?$/.test(whole));
  const amount = Number(split ? `${whole.replace(/\D/g, '')}.${cents}` : number.replace(/\D/g, ''));
  const at = written.indexOf(number);
  if (!(amount > 0)) return null;
  // Without cents in the rate, small amounts would all be nothing.
  return { before: text.slice(0, at), after: text.slice(at + number.length), amount, digits: split || amount < 1000 ? 2 : 0 };
}

/** What a pack of Robux costs somebody at Roblox. */
export interface Price {
  code: string;
  robux: number;
  amount: number;
}

/** The currency of the option that takes the one of Roblox. */
export const AUTOMATIC = 'auto';
export const CURRENCIES = Object.keys(RATES) as Currency[];
type Currency = keyof typeof RATES;
export const isCurrency = (code: string): code is Currency => Object.hasOwn(RATES, code);

/** How Robux are written in money, and where that comes from. */
export interface Worth {
  write: (robux: number) => string;
  /** In words, for who wonders. */
  why: string;
}

/** Shops write "₱680.00" and "¥1,500", and for large numbers nobody wants cents. */
function inCurrency(code: string, thousand: number): (value: number) => string {
  const whole = thousand >= 10_000 ? { maximumFractionDigits: 0 } : {};
  const format = new Intl.NumberFormat(language(), {
    style: 'currency',
    currency: code,
    currencyDisplay: 'narrowSymbol',
    ...whole,
  });
  return (value) => format.format(value);
}

/**
 * What Robux are in money: at the price that somebody wrote down, or else at
 * the one of Roblox, in its currency or in another one. Null when none is known.
 */
export function worthOf(own: string, currency: string, price: Price | null): Worth | null {
  const rate = readRate(own);
  if (rate) {
    const write = (robux: number) => {
      // The sign goes before the currency as well: "-₱61.60".
      const sign = robux < 0 ? '-' : '';
      return `${sign}${rate.before}${money((Math.abs(robux) / 1000) * rate.amount, rate.digits)}${rate.after}`;
    };
    return { write, why: t('worthHint') };
  }
  if (!price) return null;
  const { code } = price;
  const pack = inCurrency(code, 0)(price.amount);
  const why = t('worthRoblox', pack, full(price.robux));
  let thousand = (price.amount / price.robux) * 1000;
  let wanted = code;
  if (currency !== code && isCurrency(currency) && isCurrency(code)) {
    thousand *= RATES[currency] / RATES[code];
    wanted = currency;
  }
  const write = inCurrency(wanted, thousand);
  return {
    write: (robux) => write((robux / 1000) * thousand),
    why: wanted === code ? why : `${why}\n${t('worthRates', wholeDay(Date.parse(RATES_DAY)))}`,
  };
}

let now: Worth | null = null;

export function setWorth(next: Worth | null): void {
  now = next;
}

/** Where that comes from, in words. */
export const whyWorth = (): string => now?.why ?? '';

/** What an amount of Robux is in money, or null when nobody knows what Robux cost. */
export function worth(robux: number): string | null {
  return now && robux !== 0 ? now.write(robux) : null;
}
