import type en from '../../locales/en.json';
import { direction } from './language.ts';

export type MessageKey = keyof typeof en;
export type Texts = Readonly<Record<string, string>>;
type PluralKey = { [K in MessageKey]: K extends `${infer Base}_other` ? Base : never }[MessageKey];

/** Texts in another language than the browser's. Without them, the browser looks up its own. */
let loaded: Texts | null = null;

export function speak(texts: Texts | null): void {
  loaded = texts;
}

/** Keeps the signs of a name with it, as in "Adopt Me!", where the words around it run the other way. */
const apart = (value: string) => `\u2068${value}\u2069`;

function find(key: string, values: string[]): string {
  if (!loaded) return chrome.i18n.getMessage(key, values);
  return (loaded[key] ?? '').replace(/\$([1-9])/g, (_, index) => values[Number(index) - 1] ?? '');
}

const say = (key: string, values: string[]) =>
  find(key, values.length > 0 && direction(find('language', [])) === 'rtl' ? values.map(apart) : values);

/** Text in the language that RoNoscez speaks right now. $1, $2… in a message take the values. */
export function t(key: MessageKey, ...values: (string | number)[]): string {
  return say(key, values.map(String)) || key;
}

/**
 * The language for numbers, dates and plurals. It has to fit the texts: a
 * browser in a language that RoNoscez does not speak shows English ones.
 */
export function language(): string {
  const texts = t('language');
  const browser = chrome.i18n.getUILanguage();
  const fits = browser.toLowerCase().startsWith(texts.toLowerCase()) ? browser : texts;
  // Roblox writes 1, 2, 3 on its Arabic pages, and not every browser does.
  return fits.startsWith('ar') ? `${fits}-u-nu-latn` : fits;
}

/** Text that depends on a count, with the count itself as the first value. */
export function plural(key: PluralKey, count: number, ...values: (string | number)[]): string {
  const form = new Intl.PluralRules(language()).select(count);
  const all = [formatCount(count), ...values.map(String)];
  return say(`${key}_${form}`, all) || t(`${key}_other` as MessageKey, ...all);
}

function formatCount(count: number): string {
  return count.toLocaleString(language());
}
