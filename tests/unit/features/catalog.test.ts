import { describe, expect, it } from 'vitest';
import en from '../../../locales/en.json' with { type: 'json' };
import { CATALOG, FEATURE_IDS, type FeatureId, type OptionSpec, SECTIONS } from '../../../src/catalog.ts';
import { matchPage, type PageKind } from '../../../src/core/router.ts';
import { Settings } from '../../../src/core/settings.ts';
import { createVault } from '../../../src/core/vault.ts';
import { features } from '../../../src/features/index.ts';

const messages: Record<string, string> = en;

/** One address of every kind of page, so that the list of kinds comes from the router. */
const KINDS = new Set<PageKind>(
  [
    '/home',
    '/communities',
    '/charts',
    '/games/1/x',
    '/users/1/profile',
    '/users/friends',
    '/search/users',
    '/catalog/1/x',
    '/catalog',
    '/communities/1/x',
    '/transactions',
    '/trades',
    '/users/1/inventory',
    '/my/avatar',
    '/badges/1/x',
    '/my/messages',
    '/nowhere',
  ].map((path) => matchPage(`https://www.roblox.com${path}`).kind),
);

const options = FEATURE_IDS.flatMap((id) =>
  Object.entries(CATALOG[id].options).map(([key, spec]) => [id, key, spec] as [FeatureId, string, OptionSpec]),
);

/** A value the option accepts that is not its default. */
function other(spec: OptionSpec): string | boolean {
  if (spec.type === 'toggle') return !spec.default;
  if (spec.type === 'currency') return 'EUR';
  if (spec.type === 'choice') return spec.values.find((value) => value !== spec.default) as string;
  return spec.default === '#000000' ? '#ffffff' : '#000000';
}

describe('the catalogue and the code', () => {
  it('have the same features', () => {
    expect(Object.keys(features).toSorted()).toEqual(FEATURE_IDS.toSorted());
    expect(FEATURE_IDS).toEqual(Object.keys(CATALOG));
  });

  it('give every feature its own code', () => {
    const code = Object.values(features);
    expect(code.every((run) => typeof run === 'function')).toBe(true);
    expect(new Set(code).size).toBe(code.length);
  });
});

describe('the catalogue', () => {
  it.each(options)('has a default for %s.%s that the option accepts', async (id, key, spec) => {
    const settings = await new Settings(createVault(chrome.storage.local).settings).load();
    const read = () => (settings.options(id) as Record<string, unknown>)[key];
    await settings.set(id, key, other(spec));
    expect(read()).toBe(other(spec));
    // Setting the default removes the saved value, which only happens when it is accepted.
    await settings.set(id, key, spec.default);
    expect(read()).toBe(spec.default);
    expect((await chrome.storage.local.get('settings'))['settings']).toEqual({});
  });

  it.each(options.filter(([, , spec]) => spec.type === 'choice'))('offers different choices for %s.%s', (_, __, spec) => {
    const values = spec.type === 'choice' ? spec.values : [];
    expect(values.length).toBeGreaterThan(1);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toContain(spec.default);
  });

  it.each(FEATURE_IDS)('runs %s on pages that exist', (id) => {
    const { pages } = CATALOG[id];
    if (pages === 'all') return expect(pages).toBe('all');
    expect(pages.length).toBeGreaterThan(0);
    expect(new Set(pages).size).toBe(pages.length);
    for (const kind of pages) expect(KINDS).toContain(kind);
    expect(pages).not.toContain('other');
  });

  it('lists every section once, and none that is empty', () => {
    expect(new Set(SECTIONS).size).toBe(SECTIONS.length);
    const used = new Set(FEATURE_IDS.map((id) => CATALOG[id].section));
    expect(SECTIONS.toSorted()).toEqual([...used].toSorted());
  });

  it('has words for everything the settings page shows', () => {
    const keys = [
      ...SECTIONS.flatMap((section) => [`section_${section}`, `section_${section}_about`]),
      ...FEATURE_IDS.flatMap((id) => [`f_${id}`, `f_${id}_about`]),
      ...options.flatMap(([id, key, spec]) => [
        `f_${id}_o_${key}`,
        ...(spec.type === 'choice' ? spec.values.map((value) => `f_${id}_o_${key}_${value}`) : []),
      ]),
    ];
    expect(keys.filter((key) => !messages[key])).toEqual([]);
  });
});
