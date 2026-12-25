/** What a thousand Robux cost somebody, as they wrote it. */
interface Rate {
  before: string;
  after: string;
  amount: number;
  /** Digits after the point. */
  digits: number;
}

/** Reads something like "₱699", "9.99 €" or "PHP 1,234.50". Null when there is no amount in it. */
export function readRate(text: string): Rate | null {
  const [found] = /[.,]?\d[\d.,\s]*/.exec(text) ?? [];
  if (!found) return null;
  const number = found.trim();
  // The last point or comma starts the cents, if one or two digits follow. All others only group the thousands.
  const [, whole = number, cents = ''] = /^(.*)[.,](\d{1,2})$/.exec(number) ?? [];
  const amount = Number(`${whole.replace(/\D/g, '')}.${cents || 0}`);
  const at = text.indexOf(number);
  if (!(amount > 0)) return null;
  // Without cents in the rate, small amounts would all be nothing.
  return { before: text.slice(0, at), after: text.slice(at + number.length), amount, digits: cents || amount < 1000 ? 2 : 0 };
}

let rate: Rate | null = null;

export function setRate(text: string): void {
  rate = readRate(text);
}

/** What an amount of Robux is in money, or null when nobody said what Robux cost. */
export function worth(robux: number, format: (value: number, digits: number) => string): string | null {
  if (!rate || robux === 0) return null;
  return `${rate.before}${format((robux / 1000) * rate.amount, rate.digits)}${rate.after}`;
}
