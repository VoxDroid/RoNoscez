/** What RoNoscez speaks. */
export const LANGUAGES = [
  'en',
  'id',
  'ms',
  'cs',
  'da',
  'de',
  'es',
  'fil',
  'fr',
  'it',
  'hu',
  'nl',
  'no',
  'pl',
  'pt-BR',
  'ro',
  'fi',
  'sv',
  'vi',
  'tr',
  'el',
  'bg',
  'ru',
  'uk',
  'ar',
  'hi',
  'th',
  'ko',
  'ja',
  'zh-CN',
  'zh-TW',
] as const;

export type Language = (typeof LANGUAGES)[number];

/** Accounts can be set to these, but the pages of Roblox stay English then. */
const PAGES_STAY_ENGLISH: readonly Language[] = ['ms', 'cs', 'da', 'fil', 'hu', 'no', 'ro', 'fi', 'sv', 'el', 'bg', 'ru', 'uk'];

export const isLanguage = (code: string): code is Language => (LANGUAGES as readonly string[]).includes(code);

const OTHER_NAMES: Readonly<Record<string, Language>> = { nb: 'no', nn: 'no', tl: 'fil', in: 'id', pt: 'pt-BR' };

/** The language that fits a code of a page, a browser or Roblox best, such as "de-DE", "pt_br" or "zh-Hant". */
export function closest(code: string): Language | null {
  const [first = '', ...rest] = code.toLowerCase().split(/[-_]/);
  if (first === 'zh') return rest.some((part) => ['hant', 'tw', 'hk', 'mo'].includes(part)) ? 'zh-TW' : 'zh-CN';
  const name = Object.hasOwn(OTHER_NAMES, first) ? String(OTHER_NAMES[first]) : first;
  return isLanguage(name) ? name : null;
}

export const direction = (language: string): 'rtl' | 'ltr' => (language.startsWith('ar') ? 'rtl' : 'ltr');

export interface Hints {
  /** What somebody chose in the settings of RoNoscez, or "". */
  chosen: string;
  /** `<html lang>` of the page. */
  page: string;
  /** What Roblox said about the account, or "" as long as nobody asked. */
  account: string;
  browser: string;
}

/**
 * The language to speak: the chosen one, or else the one that Roblox speaks.
 * An English page can belong to an account in a language that Roblox does not
 * show its pages in. Before Roblox was asked about that, the browser may tell.
 */
export function pick({ chosen, page, account, browser }: Hints): Language {
  if (isLanguage(chosen)) return chosen;
  const shown = closest(page) ?? 'en';
  if (shown !== 'en') return shown;
  const own = closest(account || browser);
  return own && PAGES_STAY_ENGLISH.includes(own) ? own : 'en';
}
