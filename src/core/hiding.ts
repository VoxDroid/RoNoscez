import type { Api } from '../api/index.ts';
import { LONGEST_WORD, type Maker, MOST_MAKERS, MOST_WORDS, promote, type Rules, type Vault } from './vault.ts';

export interface Named {
  placeId: number;
  name: string;
}

/** What somebody does not want to see: single experiences, words in names, and everything of some creators. */
export interface Unwanted {
  places: number[];
  words: string[];
}

const NOTHING: Unwanted = { places: [], words: [] };

/** Whether a name has one of the words in it, large or small. */
export const hasWord = (name: string, words: readonly string[]): boolean => {
  const text = name.toLowerCase();
  return words.some((word) => text.includes(word.toLowerCase()));
};

const together = (hidden: readonly { placeId: number }[], { words, makers }: Rules): Unwanted => ({
  places: [...new Set([...hidden.map(({ placeId }) => placeId), ...makers.flatMap(({ places }) => places)])],
  words,
});

/** Tells what is unwanted now, and each time that it changes. With `on` false nothing is. */
export async function unwanted(
  vault: Vault,
  on: boolean,
  signal: AbortSignal,
  changed: (now: Unwanted) => void,
): Promise<Unwanted> {
  if (!on) return NOTHING;
  let [hidden, rules] = await Promise.all([vault.hidden.get(), vault.rules.get()]);
  vault.hidden.onChange((next) => {
    hidden = next;
    changed(together(hidden, rules));
  }, signal);
  vault.rules.onChange((next) => {
    rules = next;
    changed(together(hidden, rules));
  }, signal);
  return together(hidden, rules);
}

/** A test for the lists that RoNoscez makes itself. */
export function wantedBy({ places, words }: Unwanted): (entry: Named) => boolean {
  const gone = new Set(places);
  return ({ placeId, name }) => !gone.has(placeId) && !hasWord(name, words);
}

export const sameMaker = (one: Pick<Maker, 'id' | 'type'>) => (other: Pick<Maker, 'id' | 'type'>) =>
  one.id === other.id && one.type === other.type;

/** Writes down what a creator has made by now. */
export const learnPlaces = (vault: Vault, maker: Maker, places: number[]) =>
  vault.rules.update((rules) => ({
    ...rules,
    makers: rules.makers.map((other) => (sameMaker(maker)(other) ? { ...other, places, at: Date.now() } : other)),
  }));

/** Hides everything of a creator, from now on too. */
export async function hideMaker(api: Pick<Api, 'experiences'>, vault: Vault, { id, type, name }: Omit<Maker, 'places' | 'at'>) {
  const places = await api.experiences.madeBy({ id, type });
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
