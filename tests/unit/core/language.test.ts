import { describe, expect, it } from 'vitest';
import { closest, direction, isLanguage, LANGUAGES, pick } from '../../../src/core/language.ts';

describe('the closest language', () => {
  it.each([
    ['en', 'en'],
    ['en-US', 'en'],
    ['de_de', 'de'],
    ['PT_BR', 'pt-BR'],
    ['pt', 'pt-BR'],
    ['es_mx', 'es'],
    ['fr-CA', 'fr'],
    ['ar_001', 'ar'],
    ['fil_ph', 'fil'],
    ['tl', 'fil'],
    ['in', 'id'],
    ['nb_no', 'no'],
    ['nn', 'no'],
    ['zh', 'zh-CN'],
    ['zh_cn', 'zh-CN'],
    ['zh-Hans-SG', 'zh-CN'],
    ['zh_tw', 'zh-TW'],
    ['zh-hant', 'zh-TW'],
    ['zh-HK', 'zh-TW'],
    ['zh-MO', 'zh-TW'],
    ['kk_kz', null],
    ['constructor', null],
    ['', null],
  ])('of "%s" is %s', (code, expected) => {
    expect(closest(code)).toBe(expected);
  });

  it('of everything that RoNoscez speaks is itself', () => {
    for (const code of LANGUAGES) expect(closest(code)).toBe(code);
  });
});

it('knows its own languages by their exact code only', () => {
  expect(['de', 'pt-BR', 'pt', 'toString', ''].map(isLanguage)).toEqual([true, true, false, false, false]);
});

it('knows which way people read', () => {
  expect(['ar', 'ar-EG', 'de', ''].map(direction)).toEqual(['rtl', 'rtl', 'ltr', 'ltr']);
});

describe('the language to speak', () => {
  const nothing = { chosen: '', page: 'en', account: '', browser: 'en-US' };
  it.each([
    ['is the one of the page', { page: 'de' }, 'de'],
    ['is not the one of the browser', { page: 'de', browser: 'fr' }, 'de'],
    ['is English on an English page', { browser: 'fr' }, 'en'],
    ['is English on a page in a language that RoNoscez does not speak', { page: 'xx' }, 'en'],
    ['is English on a page that does not say', { page: '' }, 'en'],
    ['is the chosen one, whatever Roblox speaks', { page: 'de', account: 'ru_ru', chosen: 'ja' }, 'ja'],
    ['can be chosen to be English', { page: 'de', chosen: 'en' }, 'en'],
    ['is not chosen by a word that is no language', { page: 'de', chosen: 'klingon' }, 'de'],
    ['is the one of the account where Roblox stays English', { account: 'ru_ru' }, 'ru'],
    ['is the one of the page before the one of the account', { page: 'de', account: 'ru_ru' }, 'de'],
    ['is English when Roblox would show the language of the account, but does not', { account: 'de_de' }, 'en'],
    ['is a guess by the browser until Roblox was asked', { browser: 'uk-UA' }, 'uk'],
    ['is no guess any more after that', { browser: 'uk-UA', account: 'en_us' }, 'en'],
    ['is English for an account in a language that nobody here speaks', { account: 'kk_kz' }, 'en'],
  ])('%s', (_, hints, expected) => {
    expect(pick({ ...nothing, ...hints })).toBe(expected);
  });

  it('is the one of the account for exactly those languages that Roblox has no pages in', () => {
    const own = LANGUAGES.filter((code) => pick({ ...nothing, account: code }) === code && code !== 'en');
    expect([...own].sort().join(' ')).toBe('bg cs da el fi fil hu ms no ro ru sv uk');
  });
});
