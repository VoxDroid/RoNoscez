import { afterEach, expect, it, vi } from 'vitest';
import { language, plural, speak, t } from '../../../src/core/i18n.ts';

afterEach(() => speak(null));

it('fills in the values', () => {
  expect(t('ratingHint', '10', 2)).toBe('10 likes, 2 dislikes');
});

it('shows the key when a text is missing', () => {
  vi.spyOn(chrome.i18n, 'getMessage').mockReturnValue('');
  expect(t('close')).toBe('close');
});

it('picks the form that fits the count', () => {
  expect(plural('members', 1)).toBe('1 member');
  expect(plural('members', 0)).toBe('0 members');
  expect(plural('members', 1234)).toBe('1,234 members');
});

it('falls back to the general form for languages with more forms', () => {
  const texts = chrome.i18n.getMessage;
  vi.spyOn(chrome.i18n, 'getUILanguage').mockReturnValue('pl');
  vi.spyOn(chrome.i18n, 'getMessage').mockImplementation((key, values) =>
    key === 'language' ? 'pl' : texts(key, values as string[]),
  );
  expect(plural('members', 3)).toBe('3 members');
});

it.each([
  ['en-GB', 'en-GB'],
  ['EN-us', 'EN-us'],
  // There are no French texts, so French numbers and plurals would not fit.
  ['fr', 'en'],
])('uses the language of the texts in a browser that speaks %s', (browser, expected) => {
  vi.spyOn(chrome.i18n, 'getUILanguage').mockReturnValue(browser);
  expect(language()).toBe(expected);
});

it('speaks another language than the browser once it has the texts', () => {
  speak({
    language: 'pl',
    close: 'Zamknij',
    placeIn: '$2: nr $1$3',
    members_one: '$1 członek',
    members_few: '$1 członków?',
    members_other: '$1 +',
  });
  expect(language()).toBe('pl');
  expect(t('close')).toBe('Zamknij');
  // Values can move, and one that nobody handed over leaves nothing behind.
  expect(t('placeIn', 3, 'RPG')).toBe('RPG: nr 3');
  expect([1, 3, 5000].map((count) => plural('members', count))).toEqual(['1 członek', '3 członków?', '5000 +']);
  expect(t('undo')).toBe('undo');
  speak(null);
  expect(t('close')).toBe('Close');
});

it('puts nothing into a value that looks like one itself', () => {
  speak({ language: 'de', by: 'Von $1', placeIn: '$1 in $2' });
  expect(t('by', '$2 & $&')).toBe('Von $2 & $&');
  expect(t('placeIn', '$2', 'x')).toBe('$2 in x');
});

it.each([
  ['ar', 'en-US', 'ar-u-nu-latn'],
  ['ar', 'ar-EG', 'ar-EG-u-nu-latn'],
  ['pt-BR', 'pt-BR', 'pt-BR'],
  ['pt-BR', 'pt-PT', 'pt-BR'],
])('writes numbers for texts in %s in a browser that speaks %s as %s', (texts, browser, expected) => {
  vi.spyOn(chrome.i18n, 'getUILanguage').mockReturnValue(browser);
  speak({ language: texts, members_other: '$1' });
  expect(language()).toBe(expected);
  expect(plural('members', 12).replace(/[\u2068\u2069]/g, '')).toBe('12');
});

it('keeps the signs of a name with it where the text runs from right to left', () => {
  speak({ language: 'ar', by: 'من $1', members_other: '$1 عضوًا', close: 'إغلاق' });
  expect(t('by', 'Adopt Me!')).toBe('من \u2068Adopt Me!\u2069');
  expect(plural('members', 100)).toBe('\u2068100\u2069 عضوًا');
  expect(t('close')).toBe('إغلاق');
  speak(null);
  expect(t('by', 'Adopt Me!')).toBe('By Adopt Me!');
});
