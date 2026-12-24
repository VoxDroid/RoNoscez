import type en from '../../locales/en.json';

export type MessageKey = keyof typeof en;
type PluralKey = { [K in MessageKey]: K extends `${infer Base}_other` ? Base : never }[MessageKey];

/** Text in the language of the browser. $1, $2… in a message take the values. */
export function t(key: MessageKey, ...values: (string | number)[]): string {
  return chrome.i18n.getMessage(key, values.map(String)) || key;
}

/** Text that depends on a count, with the count itself as the first value. */
export function plural(key: PluralKey, count: number, ...values: (string | number)[]): string {
  const form = new Intl.PluralRules(chrome.i18n.getUILanguage()).select(count);
  const exact = chrome.i18n.getMessage(`${key}_${form}`, [formatCount(count), ...values.map(String)]);
  return exact || t(`${key}_other` as MessageKey, formatCount(count), ...values);
}

function formatCount(count: number): string {
  return count.toLocaleString(chrome.i18n.getUILanguage());
}
