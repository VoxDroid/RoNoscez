import { expect, it, vi } from 'vitest';
import { language, plural, t } from '../../../src/core/i18n.ts';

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
