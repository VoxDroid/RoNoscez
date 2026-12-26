import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Collectible } from '../../../../src/api/users.ts';
import { moment } from '../../../../src/core/format.ts';
import { type Holding, sortHoldings, stack, totalRap } from '../../../../src/features/profiles/facts.ts';
import { $, $$, byName, choose, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/users/42/profile';
const USER = 'users /v1/users/42';
const ITEMS = 'inventory /v1/users/42/assets/collectibles';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const HEADER = '<div class="user-profile-header"><h1>Someone</h1></div>';

const user = { id: 42, name: 'someone', displayName: 'Someone', created: '2020-01-05T12:00:00Z' };

const item = (assetId: number, name: string, price: number | undefined, userAssetId = assetId * 10) => ({
  userAssetId,
  assetId,
  name,
  recentAveragePrice: price,
});

const THREE = [item(1, 'Hat', 100), item(2, 'Crown', 2000), item(1, 'Hat', 100, 11), item(3, 'Axe', 500)];

const chips = () => $$('.rn-shelf > *, .rn-shelf .rn-slot > *').filter((chip) => !chip.matches('.rn-slot'));
// The place for the join date stays empty until Roblox answers.
const chipTexts = () => chips().map(textOf).filter(Boolean);
const rap = () => $$('.rn-pills button').find((button) => textOf(button).startsWith('RAP')) as HTMLButtonElement;
const tiles = () => $$('dialog .rn-tile').map((tile) => textOf($('.rn-tile-name', tile)));
const facts = () => $$('dialog .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))]);
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

async function open(routes: Record<string, unknown> = { [USER]: user, [ITEMS]: { data: THREE } }) {
  page(HEADER);
  return run('profileFacts', WHERE, routes);
}

async function dialog(data: unknown[] = THREE) {
  const running = await open({ [USER]: user, [ITEMS]: { data } });
  await vi.waitFor(() => expect(rap()).toBeDefined());
  rap().click();
  return running;
}

async function type(text: string) {
  const box = byName<HTMLInputElement>('Search items');
  box.value = text;
  box.dispatchEvent(new Event('input'));
}

describe('stack', () => {
  it('puts copies together and keeps the first of each', () => {
    const list = [
      { assetId: 1, userAssetId: 5 },
      { assetId: 2, userAssetId: 6 },
      { assetId: 1, userAssetId: 7 },
    ] as Collectible[];
    expect(stack(list)).toEqual([
      { assetId: 1, userAssetId: 5, copies: 2 },
      { assetId: 2, userAssetId: 6, copies: 1 },
    ]);
    expect(stack([])).toEqual([]);
    expect(list[0]).not.toHaveProperty('copies');
  });
});

describe('sortHoldings', () => {
  const list = [
    { name: 'b', recentAveragePrice: 5 },
    { name: 'C', recentAveragePrice: 9 },
    { name: 'a', recentAveragePrice: 1 },
  ] as Holding[];
  const names = (result: Holding[]) => result.map((entry) => entry.name);

  it.each([
    ['dearest', ['C', 'b', 'a']],
    ['cheapest', ['a', 'b', 'C']],
    ['name', ['a', 'b', 'C']],
  ] as const)('sorts %s', (sort, expected) => {
    expect(names(sortHoldings(list, sort))).toEqual(expected);
    expect(names(list)).toEqual(['b', 'C', 'a']);
  });
});

describe('totalRap', () => {
  it('adds up every copy', () => {
    expect(totalRap([{ recentAveragePrice: 5 }, { recentAveragePrice: 7 }] as Collectible[])).toBe(12);
    expect(totalRap([])).toBe(0);
  });
});

describe('profile facts', () => {
  it('adds the join date, the value of the collectibles and the id to the header', async () => {
    const { errors } = await open();
    await vi.waitFor(() => expect(chipTexts()).toEqual(['Joined Jan 5, 2020', 'ID 42', 'RAP 2.7K']));
    expect($('.user-profile-header > .rn-pills')).toBeDefined();
    const joined = chips()[0] as HTMLElement;
    expect(joined.title).toBe(`${moment(Date.parse(user.created))} (6 years ago)`);
    expect(rap().title).toBe('4 collectibles. Press to look through them.');
    expect(byName('ID 42').title).toBe('Copy the ID');
    // Streamer mode covers it, because it leads to the name.
    expect(byName('ID 42').classList.contains('rn-user-id')).toBe(true);
    expect(errors).toEqual([]);
  });

  it('copies the id', async () => {
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await open();
    await vi.waitFor(() => expect(byName('ID 42')).toBeDefined());
    byName('ID 42').click();
    expect(copied).toHaveBeenCalledWith('42');
  });

  it('counts one collectible as one', async () => {
    await open({ [USER]: user, [ITEMS]: { data: [item(1, 'Hat', 7)] } });
    await vi.waitFor(() => expect(textOf(rap())).toBe('RAP 7'));
    expect(rap().title).toBe('1 collectible. Press to look through it.');
  });

  it('shows the collection in a dialog, dearest first', async () => {
    await dialog();
    expect(textOf($('dialog h2'))).toBe('Collectibles');
    expect($('dialog').classList.contains('rn-wide-dialog')).toBe(true);
    expect(facts()).toEqual([
      ['Total RAP', 'Robux 2,700'],
      ['Items', '4'],
      ['Different items', '3'],
    ]);
    expect($('dialog .rn-fact').title).toBe('RAP is the recent average price: what an item has sold for lately.');
    expect(tiles()).toEqual(['Crown', 'Axe', 'Hat']);
    const [crown, , hat] = $$('dialog .rn-tile') as [HTMLElement, HTMLElement, HTMLElement];
    expect(crown.getAttribute('href')).toBe('/catalog/2/item');
    expect(crown.title).toBe('Crown');
    expect(textOf($('.rn-tile-numbers', crown))).toBe('Robux 2,000');
    expect(textOf($('.rn-tile-numbers', hat))).toBe('Robux 100×2');
    expect($$('dialog .rn-note')).toHaveLength(0);
  });

  it('sorts and searches the collection', async () => {
    await dialog();
    choose('Sort by', 'cheapest');
    expect(tiles()).toEqual(['Hat', 'Axe', 'Crown']);
    choose('Sort by', 'name');
    expect(tiles()).toEqual(['Axe', 'Crown', 'Hat']);
    await type('  A ');
    await vi.waitFor(() => expect(tiles()).toEqual(['Axe', 'Hat']));
    choose('Sort by', 'dearest');
    expect(tiles()).toEqual(['Axe', 'Hat']);
    await type('zzz');
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing matches your search.'));
    await type('');
    await vi.waitFor(() => expect(tiles()).toEqual(['Crown', 'Axe', 'Hat']));
  });

  it('shows 24 items at first and keeps a hostile name as text', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    await dialog([item(1, hostile, 9999), ...Array.from({ length: 25 }, (_, index) => item(index + 2, `I${index}`, undefined))]);
    expect(tiles()).toHaveLength(24);
    expect(tiles()[0]).toBe(hostile);
    expect($$('dialog .rn-tile img')).toHaveLength(0);
    byName('Show more', $('dialog')).click();
    expect(tiles()).toHaveLength(26);
  });

  it('says that only part of a huge collection is counted', async () => {
    let next = 0;
    const { roblox } = await open({
      [USER]: user,
      [ITEMS]: () => ({ data: [item(1, 'Hat', 100, ++next)], nextPageCursor: `c${next}` }),
    });
    await vi.waitFor(() => expect(textOf(rap())).toBe('RAP 5K+'));
    expect(roblox.to(ITEMS)).toHaveLength(50);
    rap().click();
    expect(textOf($('dialog .rn-note'))).toBe('This is a very large collection. Only the first 50 items are counted.');
    expect(textOf($('dialog .rn-tile-numbers'))).toBe('Robux 100×50');
  });

  it.each([
    ['nothing', []],
    ['only broken entries', [{ assetId: 'x' }]],
  ])('shows no value for %s', async (_, data) => {
    const { roblox, errors } = await open({ [USER]: user, [ITEMS]: { data } });
    await vi.waitFor(() => expect(chipTexts()).toEqual(['Joined Jan 5, 2020', 'ID 42']));
    await vi.waitFor(() => expect(roblox.to(ITEMS)).toHaveLength(1));
    await settle();
    expect(chipTexts()).toEqual(['Joined Jan 5, 2020', 'ID 42']);
    expect(errors).toEqual([]);
  });

  it('says that an inventory is private', async () => {
    const { errors } = await open({ [USER]: user, [ITEMS]: status(403) });
    await vi.waitFor(() => expect(chipTexts()).toEqual(['Joined Jan 5, 2020', 'Private inventory', 'ID 42']));
    expect(errors).toEqual([]);
  });

  it.each([
    [401, 'signedOut'],
    [500, 'server'],
  ])('reports %i from the inventory instead of calling it private', async (code, kind) => {
    const { errors } = await open({ [USER]: user, [ITEMS]: status(code) });
    await vi.waitFor(() => expect(errors).toMatchObject([{ kind }]));
    await vi.waitFor(() => expect(chipTexts()).toEqual(['Joined Jan 5, 2020', 'ID 42']));
  });

  it('keeps the rest when the join date cannot be read', async () => {
    const { errors } = await open({ [USER]: status(500), [ITEMS]: { data: THREE } });
    await vi.waitFor(() => expect(chipTexts()).toEqual(['ID 42', 'RAP 2.7K']));
    await vi.waitFor(() => expect(errors).toMatchObject([{ kind: 'server' }]));
  });

  it('waits for the header, and moves into the one that Roblox draws again', async () => {
    const { roblox } = await run('profileFacts', WHERE, { [USER]: user, [ITEMS]: { data: THREE } });
    expect(roblox.calls).toHaveLength(0);
    page(HEADER);
    await vi.waitFor(() => expect(chipTexts()).toHaveLength(3));
    $('.user-profile-header').remove();
    page(HEADER);
    await vi.waitFor(() => expect($$('.user-profile-header > .rn-pills')).toHaveLength(1));
    expect(chipTexts()).toHaveLength(3);
  });

  it('adds nothing more when the page is left during the requests', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open({
      [USER]: user,
      [ITEMS]: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await vi.waitFor(() => expect(roblox.to(ITEMS)).toHaveLength(1));
    stop();
    answer({ data: THREE });
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the header row and the dialog away when turned off', async () => {
    const { vault } = await dialog();
    await vault.settings.update((saved) => ({ ...saved, profileFacts: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    expect($$('dialog')).toHaveLength(0);
    expect(textOf($('.user-profile-header'))).toBe('Someone');
  });
});
