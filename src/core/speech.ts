import { speak, type Texts, t } from './i18n.ts';
import { closest, isLanguage, type Language, pick } from './language.ts';
import type { Vault } from './vault.ts';

/** What a page asks the background script for: the texts of a language. */
export interface TextsWanted {
  texts: Language;
}

export const wantsTexts = (message: unknown): message is TextsWanted =>
  isLanguage(String((message as Partial<TextsWanted> | null)?.texts));

const KEPT = 'texts';

/** What the background script found last, so that the next page does not have to wait for it. */
interface Kept {
  language: Language;
  version: string;
  all: Texts;
}

/** Reads the texts of a language from the files of the extension. Pages of websites cannot do that. */
export async function readTexts(language: Language): Promise<Texts> {
  const file = chrome.runtime.getURL(`_locales/${language.replace('-', '_')}/messages.json`);
  const messages = (await (await fetch(file)).json()) as Record<string, { message: string }>;
  // The browser wants "$v1$" where our own files have "$1".
  return Object.fromEntries(
    Object.entries(messages).map(([key, { message }]) => [key, message.replace(/\$v([1-9])\$/g, '$$$1')]),
  );
}

/** For the background script: reads the texts and leaves them where every page finds them at once. */
export async function keepTexts(area: chrome.storage.StorageArea, language: Language): Promise<Texts> {
  const all = await readTexts(language);
  const kept: Kept = { language, version: chrome.runtime.getManifest().version, all };
  // Without room for them, the next page asks again.
  await area.set({ [KEPT]: kept }).catch(() => undefined);
  return all;
}

/** There can be new ones, also under the same version while somebody works on them. */
export const forgetTexts = (area: chrome.storage.StorageArea): Promise<void> => area.remove(KEPT);

async function textsFor(area: chrome.storage.StorageArea, language: Language): Promise<Texts> {
  const kept = (await area.get(KEPT))[KEPT] as Kept | undefined;
  if (kept?.language === language && kept.version === chrome.runtime.getManifest().version) return kept.all;
  return chrome.runtime.sendMessage({ texts: language } satisfies TextsWanted);
}

const pageLanguage = () => document.documentElement.lang;

/** The language for a page of Roblox: what Roblox speaks to this person, unless they chose another one here. */
export async function forPage(vault: Vault): Promise<Language> {
  const [chosen, account, before] = await Promise.all([vault.language.get(), vault.account.get(), vault.spoken.get()]);
  const hints = { page: pageLanguage(), account: account.language, browser: chrome.i18n.getUILanguage() };
  const roblox = pick({ ...hints, chosen: '' });
  if (roblox !== before) await vault.spoken.set(roblox).catch(() => undefined);
  return pick({ ...hints, chosen });
}

/** The language for the settings, which have no page of Roblox around them. */
export async function forSettings(vault: Vault): Promise<Language> {
  const [chosen, spoken] = await Promise.all([vault.language.get(), vault.spoken.get()]);
  return closest(chosen) ?? closest(spoken) ?? closest(chrome.i18n.getUILanguage()) ?? 'en';
}

const DAY = 24 * 60 * 60_000;

/**
 * An English page can belong to an account in a language that Roblox does not
 * show its pages in. Only Roblox knows, so it is asked once a day, and always
 * on the page where people change it.
 */
export async function askAccount(vault: Vault, userId: number, ask: () => Promise<string>, now = Date.now()): Promise<void> {
  if (closest(pageLanguage()) !== 'en') return;
  const { userId: before, at } = await vault.account.get();
  if (before === userId && now - at < DAY && !location.pathname.startsWith('/my/account')) return;
  const language = await ask();
  await vault.account.set({ userId, language, at: now });
}

/** Speaks a language from now on, and says which one it became: without its texts it stays the browser's. */
export async function speakIn(language: Language, load: (language: Language) => Promise<Texts | undefined>): Promise<string> {
  speak(null);
  // The browser has the texts of its own language ready.
  if (t('language') !== language) speak((await load(language).catch(() => undefined)) ?? null);
  return t('language');
}

export const fromPage = (area: chrome.storage.StorageArea) => (language: Language) => textsFor(area, language);
