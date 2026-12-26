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

let rate: Rate | null = null;

export function setRate(text: string): void {
  rate = readRate(text);
}

/** What an amount of Robux is in money, or null when nobody said what Robux cost. */
export function worth(robux: number, format: (value: number, digits: number) => string): string | null {
  if (!rate || robux === 0) return null;
  // The sign goes before the currency as well: "-₱61.60".
  const sign = robux < 0 ? '-' : '';
  return `${sign}${rate.before}${format((Math.abs(robux) / 1000) * rate.amount, rate.digits)}${rate.after}`;
}
