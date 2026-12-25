/**
 * Says what is wrong with the translations in locales/.
 *
 *   node scripts/languages.ts          all of them
 *   node scripts/languages.ts de fr    only these
 */
import { readdirSync, readFileSync } from 'node:fs';

export type Messages = Record<string, string>;

/** What Chrome Web Store lets a short description be. */
const LONGEST_ABOUT = 132;

const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];

export const readMessages = (name: string): Messages => JSON.parse(readFileSync(`locales/${name}.json`, 'utf8'));

export const placeholders = (text: string): string[] => [...new Set(text.match(/\$[1-9]/g))].sort();

/** The numbers that each plural form of a language is for, out of those that people see. */
export function formsOf(language: string): Map<string, number[]> {
  const rules = new Intl.PluralRules(language);
  const forms = new Map<string, number[]>();
  for (let count = 0; count <= 1000; count++) {
    const form = rules.select(count);
    forms.set(form, [...(forms.get(form) ?? []), count]);
  }
  return forms;
}

/** Every key that a translation needs: other languages have more or fewer forms for "1 friend, 2 friends". */
export function keysFor(language: string, english: Messages): string[] {
  const known = formsOf(language);
  const forms = FORMS.filter((form) => form === 'other' || known.has(form));
  return Object.keys(english).flatMap((key) => {
    if (key.endsWith('_one') && `${key.slice(0, -4)}_other` in english) return [];
    const base = key.endsWith('_other') && `${key.slice(0, -6)}_one` in english && key.slice(0, -6);
    return base ? forms.map((form) => `${base}_${form}`) : [key];
  });
}

/** What is wrong with a translation, compared with the English texts. */
export function mistakes(name: string, translation: Messages, english: Messages): string[] {
  const language = name.replace('_', '-');
  const forms = formsOf(language);
  const keys = keysFor(language, english);
  const found = keys.filter((key) => !translation[key]?.trim()).map((key) => `${key} is missing`);
  if (translation['language'] !== language) found.push(`language is not "${language}"`);
  if (String(translation['extensionAbout']).length > LONGEST_ABOUT) found.push(`extensionAbout is longer than ${LONGEST_ABOUT}`);
  for (const [key, text] of Object.entries(translation)) {
    if (!keys.includes(key)) {
      found.push(`${key} is not needed`);
      continue;
    }
    if (text !== text.trim()) found.push(`${key} has a space at its start or end`);
    const form = /_(zero|one|two|few|many)$/.exec(key)?.[1] ?? '';
    const source = english[key] ?? english[key.replace(/_[a-z]+$/, '_other')] ?? '';
    // A form for one number only can be a word, such as "a friend".
    const optional = forms.get(form)?.length === 1 && !(key in english && !key.endsWith('_one')) ? '$1' : '';
    const [has, needs] = [text, source].map((value) => placeholders(value).filter((value) => value !== optional));
    if (String(has) !== String(needs)) found.push(`${key} has other values than the English text`);
  }
  return found;
}

if (import.meta.main) {
  const english = readMessages('en');
  const asked = process.argv.slice(2);
  const names = readdirSync('locales').map((file) => file.replace('.json', ''));
  for (const name of asked.length > 0 ? asked : names) {
    const found = mistakes(name, readMessages(name), english);
    console.log(`${name}: ${found.length === 0 ? 'complete' : `\n  ${found.join('\n  ')}`}`);
    if (found.length > 0) process.exitCode = 1;
  }
}
