import type { Api } from '../api/index.ts';
import { LONGEST_WORD, type Maker, MOST_MAKERS, MOST_PLACES, MOST_WORDS, promote, type Rules, type Vault } from './vault.ts';

export interface Named {
  placeId: number;
  name: string;
}

/** What somebody does not want to see: single experiences, words in names, and everything of some creators. */
export interface Unwanted {
  places: number[];
  words: string[];
}

export const NOTHING: Unwanted = { places: [], words: [] };

/** The same letters in one form. In Greek, a small sigma is another one at the end of a word. */
const plain = (text: string) => text.normalize('NFC').toLowerCase().replaceAll('ς', 'σ');

/** Whether a name has one of the words in it, large or small. */
export const hasWord = (name: string, words: readonly string[]): boolean => {
  if (words.length === 0 || !name) return false;
  const text = plain(name);
  return words.some((word) => text.includes(plain(word)));
};

const together = (hidden: readonly { placeId: number }[], { words, makers }: Rules): Unwanted => ({
  places: [...new Set([...hidden.map(({ placeId }) => placeId), ...makers.flatMap(({ places }) => places)])],
  words,
});

/** What is unwanted at this moment. */
export const unwantedNow = async (vault: Vault): Promise<Unwanted> => together(await vault.hidden.get(), await vault.rules.get());

/** Tells what is unwanted now, and each time that it changes. While `on` says no, nothing is. */
export async function unwanted(
  vault: Vault,
  on: () => boolean,
  signal: AbortSignal,
  changed: (now: Unwanted) => void,
): Promise<Unwanted> {
  let hidden: readonly { placeId: number }[] | null = null;
  let rules: Rules | null = null;
  /** Whether what was told last was said with hiding on. */
  let was = false;
  const now = () => {
    was = on();
    return was ? together(hidden as readonly { placeId: number }[], rules as Rules) : NOTHING;
  };
  // While hiding stays off, there is never anything new to tell. A feature that is ending in this very change is left alone.
  const tell = () => !signal.aborted && hidden && rules && (was || on()) && changed(now());
  // Listens before it reads, so that nothing can change unseen in between.
  vault.hidden.onChange((next) => {
    hidden = next;
    tell();
  }, signal);
  vault.rules.onChange((next) => {
    rules = next;
    tell();
  }, signal);
  vault.settings.onChange(() => on() !== was && tell(), signal);
  const [hiddenThen, rulesThen] = await Promise.all([vault.hidden.get(), vault.rules.get()]);
  hidden ??= hiddenThen;
  rules ??= rulesThen;
  return now();
}

/** A test for the lists that RoNoscez makes itself. */
export function wantedBy({ places, words }: Unwanted): (entry: Named) => boolean {
  const gone = new Set(places);
  return ({ placeId, name }) => !gone.has(placeId) && !hasWord(name, words);
}

export const sameMaker = (one: Pick<Maker, 'id' | 'type'>) => (other: Pick<Maker, 'id' | 'type'>) =>
  one.id === other.id && one.type === other.type;

/** Creators make new experiences now and then. */
const DAY = 24 * 60 * 60_000;
/** How many creators are asked about on one page, so that nothing that somebody is waiting for has to wait too. */
const AT_ONCE = 3;

/**
 * The creators whose latest experiences are to be looked up now, those that waited longest first. That is written
 * down before Roblox is asked, so other tabs leave them alone, and one that is gone is not asked about all day.
 */
export async function claimMakers(vault: Vault): Promise<Maker[]> {
  const now = Date.now();
  const due = ({ makers }: Rules) =>
    makers
      .filter(({ at }) => Math.abs(now - at) >= DAY)
      .sort((a, b) => a.at - b.at)
      .slice(0, AT_ONCE);
  if (due(await vault.rules.get()).length === 0) return [];
  let mine: Maker[] = [];
  await vault.rules.update((rules) => {
    mine = due(rules);
    return { ...rules, makers: rules.makers.map((maker) => (mine.includes(maker) ? { ...maker, at: now } : maker)) };
  });
  return mine;
}

/** Adds what a creator has made of late to what is known. */
export const learnPlaces = (vault: Vault, maker: Maker, latest: number[]) =>
  vault.rules.update((rules) => ({
    ...rules,
    makers: rules.makers.map((other) =>
      sameMaker(maker)(other) ? { ...other, places: [...new Set([...latest, ...other.places])].slice(0, MOST_PLACES) } : other,
    ),
  }));

/** Hides everything of a creator, from now on too. */
export async function hideMaker(api: Pick<Api, 'experiences'>, vault: Vault, { id, type, name }: Omit<Maker, 'places' | 'at'>) {
  const places = await (await api.experiences.madeBy({ id, type })).slice(0, MOST_PLACES);
  const maker = { id, type, name, places, at: Date.now() };
  await vault.rules.update((rules) => ({ ...rules, makers: promote(rules.makers, maker, sameMaker(maker), MOST_MAKERS) }));
}

export const unhideMaker = (vault: Vault, maker: Pick<Maker, 'id' | 'type'>) =>
  vault.rules.update((rules) => ({ ...rules, makers: rules.makers.filter((other) => !sameMaker(maker)(other)) }));

/** Hides all experiences with this in their name. The same word is not there twice. */
export const hideWord = (vault: Vault, text: string) =>
  vault.rules.update((rules) => {
    const word = text.trim().slice(0, LONGEST_WORD);
    const same = (other: string) => other.toLowerCase() === word.toLowerCase();
    return word ? { ...rules, words: promote(rules.words, word, same, MOST_WORDS) } : rules;
  });

export const unhideWord = (vault: Vault, word: string) =>
  vault.rules.update((rules) => ({ ...rules, words: rules.words.filter((other) => other !== word) }));
