import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { speak, t } from '../../../src/core/i18n.ts';
import {
  askAccount,
  forPage,
  forSettings,
  fromPage,
  keepTexts,
  readTexts,
  speakIn,
  wantsTexts,
} from '../../../src/core/speech.ts';
import { createVault, type Vault } from '../../../src/core/vault.ts';
import type { FakeStorage } from '../../support/chrome.ts';
import { textFiles } from '../../support/texts.ts';

const GERMAN = { language: 'de', close: 'Schließen', placeIn: 'Nr. $1 in $2, $1', underShare: '< $1 $' };
const values = () => (chrome.storage.local as unknown as FakeStorage).values;
const speaksLike = (browser: string) => vi.spyOn(chrome.i18n, 'getUILanguage').mockReturnValue(browser);
let vault: Vault;

beforeEach(() => {
  vault = createVault(chrome.storage.local);
});
afterEach(() => {
  speak(null);
  document.documentElement.lang = '';
});

describe('the texts of a language', () => {
  it('come from its file, with the values as in our own files', async () => {
    const asked = textFiles({ de: GERMAN, pt_BR: { language: 'pt-BR' } });
    expect(await readTexts('de')).toEqual(GERMAN);
    expect(await readTexts('pt-BR')).toEqual({ language: 'pt-BR' });
    expect(asked).toEqual(['de', 'pt_BR']);
  });

  it('are kept for the next page', async () => {
    textFiles({ de: GERMAN });
    expect(await keepTexts(chrome.storage.local, 'de')).toEqual(GERMAN);
    expect(values()['texts']).toEqual({ language: 'de', version: '0.1.0', all: GERMAN });
  });

  it('arrive without being kept when the disk is full', async () => {
    textFiles({ de: GERMAN });
    vi.spyOn(chrome.storage.local, 'set').mockRejectedValue(new Error('full'));
    expect(await keepTexts(chrome.storage.local, 'de')).toEqual(GERMAN);
  });

  it('are what a page finds at once, or else asks the background script for', async () => {
    const ask = vi.spyOn(chrome.runtime, 'sendMessage').mockResolvedValue(GERMAN as never);
    const load = fromPage(chrome.storage.local);
    expect(await load('de')).toEqual(GERMAN);
    ask.mockClear();
    await chrome.storage.local.set({ texts: { language: 'de', version: '0.1.0', all: { close: 'Zu' } } });
    expect(await load('de')).toEqual({ close: 'Zu' });
    expect(ask).not.toHaveBeenCalled();
    expect(await load('fr')).toEqual(GERMAN);
    expect(ask).toHaveBeenLastCalledWith({ texts: 'fr' });
    // After an update there can be new ones.
    await chrome.storage.local.set({ texts: { language: 'de', version: '0.0.9', all: { close: 'Alt' } } });
    expect(await load('de')).toEqual(GERMAN);
    expect(ask).toHaveBeenLastCalledWith({ texts: 'de' });
  });

  it.each([
    [{ texts: 'de' }, true],
    [{ texts: 'pt-BR' }, true],
    [{ texts: 'pt_BR' }, false],
    [{ texts: '../secret' }, false],
    [{ texts: 5 }, false],
    [{}, false],
    ['de', false],
    [null, false],
    [undefined, false],
  ])('are asked for by %j: %s', (message, expected) => {
    expect(wantsTexts(message)).toBe(expected);
  });
});

describe('speaking', () => {
  it('needs nothing for the language of the browser', async () => {
    const load = vi.fn();
    expect(await speakIn('en', load)).toBe('en');
    expect(load).not.toHaveBeenCalled();
    expect(t('close')).toBe('Close');
  });

  it('changes to another language, and back', async () => {
    expect(await speakIn('de', async () => GERMAN)).toBe('de');
    expect(t('close')).toBe('Schließen');
    expect(await speakIn('en', vi.fn())).toBe('en');
    expect(t('close')).toBe('Close');
  });

  it.each([
    ['fail to load', () => Promise.reject(new Error('gone'))],
    ['are not there', async () => undefined],
  ])('stays with the browser when the texts %s', async (_, load) => {
    expect(await speakIn('de', load)).toBe('en');
    expect(t('close')).toBe('Close');
  });
});

describe('the language for a page', () => {
  it('is the one of the page, and is remembered for the settings', async () => {
    document.documentElement.lang = 'de';
    expect(await forPage(vault)).toBe('de');
    expect(values()).toEqual({ spoken: 'de' });
    const write = vi.spyOn(chrome.storage.local, 'set');
    expect(await forPage(vault)).toBe('de');
    expect(write).not.toHaveBeenCalled();
    expect(await forSettings(vault)).toBe('de');
  });

  it('is the chosen one, and what Roblox speaks is still remembered', async () => {
    document.documentElement.lang = 'de';
    await vault.language.set('ja');
    expect(await forPage(vault)).toBe('ja');
    expect(await forSettings(vault)).toBe('ja');
    await vault.language.set('');
    expect(await forSettings(vault)).toBe('de');
  });

  it('is the one of the account where Roblox stays English', async () => {
    document.documentElement.lang = 'en';
    await vault.account.set({ userId: 7, language: 'ru_ru', at: 1 });
    expect(await forPage(vault)).toBe('ru');
  });

  it('is there even if it cannot be remembered', async () => {
    document.documentElement.lang = 'de';
    vi.spyOn(chrome.storage.local, 'set').mockRejectedValue(new Error('full'));
    expect(await forPage(vault)).toBe('de');
  });
});

describe('the language for the settings', () => {
  it.each([
    ['tr-TR', 'tr'],
    ['kk', 'en'],
  ])('is the one of a browser in %s before Roblox was open: %s', async (browser, expected) => {
    speaksLike(browser);
    expect(await forSettings(vault)).toBe(expected);
  });
});

describe('asking for the language of the account', () => {
  const NOW = 1_800_000_000_000;
  const DAY = 86_400_000;
  const ask = () => vi.fn(async () => 'ru_ru');
  beforeEach(() => {
    document.documentElement.lang = 'en-US';
    history.replaceState(null, '', '/home');
  });

  it('happens on an English page, and the answer is kept', async () => {
    const question = ask();
    await askAccount(vault, 7, question, NOW);
    expect(question).toHaveBeenCalledOnce();
    expect(await vault.account.get()).toEqual({ userId: 7, language: 'ru_ru', at: NOW });
  });

  it('does not happen where the page tells', async () => {
    document.documentElement.lang = 'de';
    const question = ask();
    await askAccount(vault, 7, question, NOW);
    expect(question).not.toHaveBeenCalled();
  });

  it.each([
    ['not again on the same day', 7, NOW + DAY - 1, '/home', 0],
    ['again a day later', 7, NOW + DAY, '/home', 1],
    ['again for somebody else', 8, NOW + 1, '/home', 1],
    ['always where people change it', 7, NOW + 1, '/my/account', 1],
    ['also on the parts of that page', 7, NOW + 1, '/my/account/info', 1],
  ])('happens %s', async (_, userId, now, path, times) => {
    await vault.account.set({ userId: 7, language: 'en_us', at: NOW });
    history.replaceState(null, '', path);
    const question = ask();
    await askAccount(vault, userId, question, now);
    expect(question).toHaveBeenCalledTimes(times);
  });

  it('happens with the clock of the computer', async () => {
    await askAccount(vault, 7, ask());
    expect(Math.abs((await vault.account.get()).at - Date.now())).toBeLessThan(5000);
  });

  it('leaves everything as it was without an answer', async () => {
    await expect(askAccount(vault, 7, () => Promise.reject(new Error('busy')), NOW)).rejects.toThrow('busy');
    expect(values()).toEqual({});
  });
});
