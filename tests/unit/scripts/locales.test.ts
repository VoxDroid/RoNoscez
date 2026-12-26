import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keysFor, mistakes, placeholders, readMessages } from '../../../scripts/languages.ts';
import { manifest } from '../../../scripts/manifest.ts';
import { CATALOG, FEATURE_IDS, SECTIONS } from '../../../src/catalog.ts';
import { LANGUAGES } from '../../../src/core/language.ts';

const read = (path: string) => readFileSync(resolve(path), 'utf8');
const messages = JSON.parse(read('locales/en.json')) as Record<string, string>;
const keys = Object.keys(messages);
const sources = new Map(
  readdirSync(resolve('src'), { recursive: true, encoding: 'utf8' })
    .map((file) => `src/${file.replaceAll('\\', '/')}`)
    .filter((file) => file.endsWith('.ts') && file !== 'src/core/i18n.ts')
    .map((file) => [file, read(file)]),
);

/** The arguments of every call that looks up a message, split at the top commas. */
function calls(code: string): { name: string; args: string[] }[] {
  const found: { name: string; args: string[] }[] = [];
  for (const match of code.matchAll(/(?<![\w.$])(t|plural|text)\(/g)) {
    const args: string[] = [];
    let depth = 0;
    let quote = '';
    let part = '';
    for (let at = match.index + match[0].length; at < code.length; at++) {
      const char = code[at] as string;
      if (quote) {
        if (char === quote) quote = '';
      } else if (char === "'" || char === '"' || char === '`') quote = char;
      else if ('([{'.includes(char)) depth++;
      else if (')]}'.includes(char)) {
        if (depth === 0) break;
        depth--;
      } else if (char === ',' && depth === 0) {
        args.push(part.trim());
        part = '';
        continue;
      }
      part += char;
    }
    if (part.trim()) args.push(part.trim());
    found.push({ name: match[1] as string, args });
  }
  return found;
}

const literals = (code: string) => [...code.matchAll(/'(\w+)'/g)].map((match) => match[1] as string);

const httpKinds = literals(/type ApiFailure = ([^;]+);/.exec(sources.get('src/core/http.ts') ?? '')?.[1] ?? '');

/** The values that a list in a file is mapped over, as in `['a', 'b'] as const).map(… t(`sort_${value}`)`. */
function mapped(prefix: string): string[] {
  const values: string[] = [];
  for (const code of sources.values()) {
    const list = new RegExp(`\\[([^[\\]]*)\\] as const\\s*\\)\\s*\\.map\\([\\s\\S]{0,80}?t\\(\`${prefix}_\\$\\{`, 'g');
    for (const match of code.matchAll(list)) values.push(...literals(match[1] ?? ''));
    // A list with a part that is not always there: `['a', ...(x ? (['b'] as const) : []), 'c'] as const`.
    const parts = new RegExp(
      `\\['(\\w+)', \\.\\.\\.\\([^\\n]*?\\['(\\w+)'\\] as const[^\\n]*?: \\[\\]\\), ([^\\]]*)\\] as const\\)\\.map\\([\\s\\S]{0,80}?t\\(\\\`${prefix}_\\$\\{`,
      'g',
    );
    for (const match of code.matchAll(parts)) values.push(match[1] as string, match[2] as string, ...literals(match[3] ?? ''));
  }
  return values;
}

function choices(id: 'serverBrowser' | 'quickJoin', option: string): readonly string[] {
  const spec = CATALOG[id].options[option];
  return spec?.type === 'choice' ? spec.values : [];
}

/** What can follow each prefix that the code puts together while it runs. */
/** What somebody can choose from in the charts. */
const charted = (name: string) => literals(new RegExp(`${name} = \\[([^\\]]*)\\]`).exec(read('src/core/charted.ts'))?.[1] ?? '');

const DYNAMIC: Record<string, readonly string[]> = {
  error: httpKinds,
  sort: mapped('sort'),
  show: mapped('show'),
  communities: mapped('communities'),
  friends: mapped('friends'),
  friendsBy: mapped('friendsBy'),
  requests: mapped('requests'),
  wear: mapped('wear'),
  worn: literals(/const GROUPS = \[([^\]]*)\]/.exec(sources.get('src/features/marketplace/wear.ts') ?? '')?.[1] ?? ''),
  transactions: literals(
    /\[\s*('Purchase'[^\]]*)\]/.exec(sources.get('src/features/marketplace/transactions.ts') ?? '')?.[1] ?? '',
  ),
  state: mapped('state'),
  trades: mapped('trades'),
  tradeStatus: mapped('tradeStatus'),
  prefer: mapped('prefer'),
  join: choices('quickJoin', 'prefer'),
  joinAbout: choices('quickJoin', 'prefer'),
  bought: [...literals(/type Order = ([^;]+);/.exec(read('src/core/spent.ts'))?.[1] ?? ''), 'each', 'together'],
  range: literals(/const RANGES = \[([^\]]*)\]/.exec(sources.get('src/features/marketplace/history.ts') ?? '')?.[1] ?? ''),
  players: charted('PLAYERS'),
  time: charted('TIMES'),
  order: charted('ORDERS'),
  tidy: literals(/const ALWAYS = \[([^\]]*)\]/.exec(sources.get('src/features/appearance/tidy.ts') ?? '')?.[1] ?? ''),
  noteOn: CATALOG.notes.pages as readonly string[],
  section: [...SECTIONS, 'privacy'],
};

/** Every key that the catalogue needs: titles, explanations and options of the settings page. */
function catalogueKeys(): string[] {
  const features = FEATURE_IDS.flatMap((id) => [
    `f_${id}`,
    `f_${id}_about`,
    ...Object.entries(CATALOG[id].options).flatMap(([option, spec]) => [
      `f_${id}_o_${option}`,
      ...(spec.type === 'choice' ? spec.values.map((value) => `f_${id}_o_${option}_${value}`) : []),
      // A text field shows an example of what goes in it.
      ...(spec.type === 'text' ? [`f_${id}_o_${option}_hint`] : []),
    ]),
  ]);
  const sections = DYNAMIC['section']?.flatMap((view) => [`section_${view}`, `section_${view}_about`]) ?? [];
  return [...features, ...sections];
}

interface Use {
  file: string;
  key: string;
  /** How many values the call hands over. */
  values: number;
}

const unexplained: string[] = [];
const uses: Use[] = [];

for (const [file, code] of sources) {
  for (const { name, args } of calls(code)) {
    const [first = '', ...rest] = args;
    const add = (key: string) => {
      const forms = name === 'plural' ? [`${key}_one`, `${key}_other`] : [key];
      // For a plural the count is the first value of the message.
      for (const form of forms) uses.push({ file, key: form, values: rest.length });
    };
    const template = /^`(\w+?)_\$\{/.exec(first)?.[1];
    if (template) {
      // Keys of the catalogue are checked against the catalogue.
      if (template === 'f' || template === 'section') continue;
      if (DYNAMIC[template]) for (const value of DYNAMIC[template]) add(`${template}_${value}`);
      else unexplained.push(`${file}: ${first}`);
      continue;
    }
    // Words that are only compared with, as in `step === -1 ? …` or `cell === 'pins' ? …`, are not keys.
    const found = literals(first.replace(/[!=]==\s*'\w+'/g, ''));
    if (found.length > 0) {
      for (const key of found) add(key);
      continue;
    }
    // `t(labels[…])`: the keys are the words that the list was made of.
    const list = /^(\w+)\[/.exec(first)?.[1];
    const made = list && new RegExp(`const ${list} =([^;]+);`).exec(code)?.[1];
    if (made) {
      for (const match of made.matchAll(/\[([^\]]*)\] as const/g)) for (const key of literals(match[1] ?? '')) add(key);
    } else if (file === 'src/options/options.ts' && first === 'key') {
      // What is written on the card for what is saved, which the search looks through.
      for (const key of literals(/const YOUR_DATA = \[([^\]]*)\]/.exec(code)?.[1] ?? '')) add(key);
    } else if (!(file === 'src/options/options.ts' && (first === 'key: string' || first === 'key as MessageKey'))) {
      unexplained.push(`${file}: ${name}(${first})`);
    }
  }
}

const used = new Set([
  // core/i18n.ts, which is not among the sources, asks for this one.
  'language',
  ...uses.map((use) => use.key),
  ...catalogueKeys(),
  ...(JSON.stringify(manifest('chrome')).match(/__MSG_\w+__/g) ?? []).map((name) => name.slice(6, -2)),
]);

describe('the English messages', () => {
  it('has keys that browsers accept', () => {
    expect(keys.filter((key) => !/^[A-Za-z0-9_@]+$/.test(key))).toEqual([]);
    // Browsers do not tell capitals apart in message names.
    expect(new Set(keys.map((key) => key.toLowerCase())).size).toBe(keys.length);
  });

  it('writes every key once', () => {
    const written = [...read('locales/en.json').matchAll(/^\s*"([^"]+)":/gm)].map((match) => match[1]);
    expect(written).toEqual(keys);
  });

  it('has words for every key', () => {
    expect(keys.filter((key) => !messages[key]?.trim())).toEqual([]);
  });

  it('has an "other" form with the same values for every "one" form', () => {
    for (const key of keys.filter((name) => name.endsWith('_one'))) {
      const other = messages[key.replace(/_one$/, '_other')];
      expect([key, other && placeholders(other)]).toEqual([key, placeholders(messages[key] ?? '')]);
    }
  });

  it('has a "one" form for every counted "other" form', () => {
    const lonely = keys.filter((key) => key.endsWith('_other') && !keys.includes(key.replace(/_other$/, '_one')));
    expect(lonely).toEqual([]);
  });
});

describe('the code and the messages', () => {
  it('can be read: every lookup is understood', () => {
    expect(unexplained).toEqual([]);
    expect(uses.length).toBeGreaterThan(200);
    for (const [prefix, values] of Object.entries(DYNAMIC)) expect([prefix, values.length > 0]).toEqual([prefix, true]);
  });

  it('has a message for everything that is looked up', () => {
    expect([...used].filter((key) => !(key in messages))).toEqual([]);
  });

  it('uses every message', () => {
    expect(keys.filter((key) => !used.has(key))).toEqual([]);
  });

  it('hands every message the values that it has room for', () => {
    const short = uses.filter(({ key, values }) =>
      placeholders(messages[key] ?? '').some((name) => Number(name.slice(1)) > values),
    );
    expect(short).toEqual([]);
  });
});

describe('the catalogue', () => {
  it.each(catalogueKeys())('has the text "%s"', (key) => {
    expect(messages[key]).toBeTruthy();
  });

  it('has no text for a feature or an option that does not exist', () => {
    const known = new Set(catalogueKeys());
    expect(keys.filter((key) => /^(f|section)_/.test(key) && !known.has(key))).toEqual([]);
  });
});

describe('translations', () => {
  const names = readdirSync(resolve('locales')).map((file) => file.replace('.json', ''));

  it('are there for every language that RoNoscez says it speaks, and for no other', () => {
    expect(names.sort()).toEqual(LANGUAGES.map((code) => code.replace('-', '_')).sort());
  });

  it.each(names)('%s is complete', (name) => {
    expect(mistakes(name, readMessages(name), messages)).toEqual([]);
  });

  it.each(names)('%s has its keys in the order of the English texts and each only once', (name) => {
    const written = [...read(`locales/${name}.json`).matchAll(/^\s*"([^"]+)":/gm)].map((match) => String(match[1]));
    expect(written).toEqual(Object.keys(readMessages(name)));
  });

  it('finds what is wrong with one', () => {
    expect(mistakes('en', messages, messages)).toEqual([]);
    const wrong = {
      ...messages,
      close: ' ',
      nonsense: 'x',
      ping: 'ms',
      extensionAbout: 'x'.repeat(133),
      copied: 'Copied ',
      language: 'de',
    };
    expect(mistakes('en', wrong, messages)).toEqual([
      'close is missing',
      'language is not "en"',
      'extensionAbout is longer than 132',
      'close has a space at its start or end',
      'copied has a space at its start or end',
      'ping has other values than the English text',
      'nonsense is not needed',
    ]);
  });

  it('knows how many forms a language has for "1 friend, 2 friends"', () => {
    const english = { language: 'en', a_one: '$1 friend', a_other: '$1 friends', sort_other: 'Another' };
    const keys = (name: string) => keysFor(name, english).join(' ');
    expect(keys('en')).toBe('language a_one a_other sort_other');
    expect(keys('ja')).toBe('language a_other sort_other');
    expect(keys('ru')).toBe('language a_one a_few a_many a_other sort_other');
    expect(keys('ar')).toBe('language a_zero a_one a_two a_few a_many a_other sort_other');
    // A form for exactly one number can be a word. In Russian the one for 1 is also the one for 21.
    const arabic = { a_zero: 'لا', a_one: 'صديق', a_two: 'صديقان', a_few: '$1', a_many: '$1', a_other: '$1', sort_other: 'x' };
    expect(mistakes('ar', { language: 'ar', ...arabic }, english)).toEqual([]);
    const russian = { a_many: '$1 друзей', a_one: 'друг', a_few: '$1 друга', a_other: '$1 друга', sort_other: 'x' };
    expect(mistakes('ru', { language: 'ru', ...russian }, english)).toEqual(['a_one has other values than the English text']);
  });
});
