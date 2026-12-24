import * as fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOST, wearing } from '../../../../src/features/marketplace/wear.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const NOW = 'avatar /v2/avatar/avatar';
const SAVE = 'avatar /v2/avatar/set-wearing-assets';
const OWNED = 'avatar /v1/avatar-inventory';
const TITLE = 'Wear up to 10 accessories';
const WHERE = 'https://www.roblox.com/my/avatar';
const PAGE = '<div class="left-wrapper"><div class="section-content"></div></div>';

const asset = (id: number, type: number, meta?: unknown) => ({
  id,
  name: `Thing ${id}`,
  assetType: { id: type, name: 'x' },
  currentVersionId: 1,
  meta,
});
const HAIR = { order: 13, puffiness: 1, version: 1 };
/** A shirt, two hats, layered hair and a jacket. */
const WORN = [asset(1, 11), asset(2, 8), asset(3, 8), asset(4, 41, HAIR), asset(5, 67, { order: 9 })];
const hats = (from: number, amount: number) =>
  Array.from({ length: amount }, (_, index) => ({ itemId: from + index, itemName: `Hat ${from + index}` }));
const ROUTES = {
  [NOW]: { assets: WORN },
  [OWNED]: (call: Call) => {
    if (call.url.searchParams.get('itemCategories[0].ItemSubType') !== '8') return { avatarInventoryItems: [] };
    return call.url.searchParams.has('pageToken')
      ? { avatarInventoryItems: [...hats(110, 2), { itemId: 9, itemName: 'Gone', availabilityStatus: 'Moderated' }] }
      : { avatarInventoryItems: [...hats(100, 10), ...hats(100, 1)], nextPageToken: 'more' };
  },
  [SAVE]: { success: true, invalidAssets: [], invalidAssetIds: [] },
};
const worn = () => $$('.rn-worn .rn-tile').map(textOf);
const tile = (name: string) => $<HTMLButtonElement>(`dialog [aria-pressed][aria-label="${name}"]`);
const note = () => textOf($('dialog [role=status]'));
const save = () => byName('Save to my avatar');
const pause = () => new Promise((resolve) => setTimeout(resolve, 10));
let reload: ReturnType<typeof vi.fn>;

beforeEach(() => {
  reload = vi.fn();
  vi.spyOn(window.location, 'reload').mockImplementation(reload as () => void);
});

async function open(routes = {}) {
  signIn();
  page(PAGE);
  const running = await run('wearMore', WHERE, { ...ROUTES, ...routes });
  await vi.waitFor(() => byName(TITLE));
  expect(running.roblox.calls).toHaveLength(0);
  byName(TITLE).click();
  return running;
}
async function ready(routes = {}) {
  const running = await open(routes);
  await vi.waitFor(() => expect($$('dialog [aria-pressed]')).toHaveLength(12));
  return running;
}

describe('what is saved', () => {
  it('leaves everything but the accessories as it is', () => {
    expect(wearing(WORN, [4, 100, 2])).toEqual([
      { id: 1 },
      { id: 5, meta: { order: 9 } },
      { id: 4, meta: HAIR },
      { id: 100 },
      { id: 2 },
    ]);
    expect(wearing(WORN, [])).toEqual([{ id: 1 }, { id: 5, meta: { order: 9 } }]);
  });

  it('never loses a thing or how it is worn, and never has more than ten accessories', () => {
    const type = fc.constantFrom(8, 41, 42, 43, 44, 45, 46, 47, 11, 12, 27, 50, 67, 78, 79, 97);
    const now = fc.uniqueArray(fc.tuple(fc.integer({ min: 1, max: 50 }), type, fc.option(fc.object(), { nil: undefined })), {
      selector: ([id]) => id,
    });
    fc.assert(
      fc.property(now, fc.array(fc.integer({ min: 1, max: 90 })), (things, chosen) => {
        const before = things.map(([id, kind, meta]) => ({ id, name: '', assetType: { id: kind }, meta }));
        const others = before.filter(({ assetType }) => ![8, 41, 42, 43, 44, 45, 46, 47].includes(assetType.id));
        const saved = wearing(before, chosen);
        const how = new Map(before.map(({ id, meta }) => [id, meta]));
        expect(saved.slice(0, others.length).map(({ id }) => id)).toEqual(others.map(({ id }) => id));
        expect(saved.length - others.length).toBe(Math.min(MOST, new Set(chosen).size));
        for (const { id, meta } of saved) expect(meta).toBe(how.get(id));
      }),
    );
  });
});

describe('wearing up to ten accessories', () => {
  it('shows what is on, and what there is', async () => {
    const { roblox, errors } = await ready();
    expect(worn()).toEqual(['Thing 2', 'Thing 3', 'Thing 4']);
    expect(note()).toBe('You wear 3 of 10.');
    expect(save().disabled).toBe(true);
    expect($$('dialog [aria-pressed]').map(textOf)).not.toContain('Gone');
    expect(roblox.to(SAVE)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('puts on ten at most, and takes off again', async () => {
    await ready();
    for (let id = 100; id < 107; id++) tile(`Hat ${id}`).click();
    expect(note()).toBe('You wear 10 of 10. Take something off to add more.');
    expect(tile('Hat 107').disabled).toBe(true);
    expect(tile('Hat 106').disabled).toBe(false);
    expect(tile('Hat 106').getAttribute('aria-pressed')).toBe('true');
    tile('Hat 106').click();
    expect(tile('Hat 107').disabled).toBe(false);
    byName('Take off Thing 2').click();
    expect(worn()).not.toContain('Thing 2');
    expect((document.activeElement as HTMLElement).getAttribute('aria-label')).toBe('Take off Thing 3');
    // The list that is drawn again knows it too.
    tile('Hat 107').click();
    tile('Hat 108').click();
    const input = byName<HTMLInputElement>('Search your items');
    input.value = 'HAT 10';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect($$('dialog [aria-pressed]')).toHaveLength(10));
    expect(tile('Hat 108').getAttribute('aria-pressed')).toBe('true');
    expect(tile('Hat 109').disabled).toBe(true);
  });

  it('keeps the place when the last one is taken off', async () => {
    await ready({ [NOW]: { assets: [asset(100, 8)] } });
    byName('Take off Thing 100').click();
    expect(document.activeElement).toBe(tile('Hat 100'));
    expect(save().disabled).toBe(false);
    tile('Hat 100').click();
    expect(save().disabled).toBe(true);
  });

  it('saves with one request, made from what is worn at that moment, and loads the page again', async () => {
    let now = WORN;
    const { roblox } = await ready({ [NOW]: () => ({ assets: now }) });
    tile('Hat 100').click();
    // Put on in another tab in the meantime.
    now = [...WORN, asset(6, 12)];
    save().click();
    expect(save().disabled).toBe(true);
    save().click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(roblox.to(SAVE).map((call) => call.body)).toEqual([
      { assets: [{ id: 1 }, { id: 5, meta: { order: 9 } }, { id: 6 }, { id: 2 }, { id: 3 }, { id: 4, meta: HAIR }, { id: 100 }] },
    ]);
  });

  it.each([
    ['a thing without a number', { assets: [...WORN, { name: 'broken' }] }],
    ['no list', {}],
  ])('saves nothing when Roblox answers with %s', async (_, odd) => {
    let answer: unknown = { assets: WORN };
    const { roblox } = await ready({ [NOW]: () => answer });
    tile('Hat 100').click();
    answer = odd;
    save().click();
    await vi.waitFor(() => expect($$('dialog [role=alert]')).toHaveLength(1));
    expect(roblox.to(SAVE)).toHaveLength(0);
    expect(save().disabled).toBe(false);
  });

  it.each([
    ['says no', { success: false }],
    ['leaves something out', { success: true, invalidAssetIds: [100] }],
  ])('says so when Roblox %s, and loads the page again after closing', async (_, answer) => {
    await ready({ [SAVE]: answer });
    tile('Hat 100').click();
    save().click();
    await vi.waitFor(() => expect(textOf($('dialog [role=alert]'))).toContain('Roblox did not accept all of this.'));
    expect(reload).not.toHaveBeenCalled();
    expect(save().disabled).toBe(false);
    byName('Close', $('dialog')).click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it('does not cut off a save when it is closed', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const slow = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const { roblox } = await ready({ [SAVE]: slow });
    tile('Hat 100').click();
    save().click();
    await vi.waitFor(() => expect(roblox.to(SAVE)).toHaveLength(1));
    byName('Close', $('dialog')).click();
    await pause();
    expect(reload).not.toHaveBeenCalled();
    finish({ success: true });
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it('changes nothing when it is closed without saving', async () => {
    const { roblox } = await ready();
    tile('Hat 100').click();
    byName('Close', $('dialog')).click();
    await pause();
    expect(reload).not.toHaveBeenCalled();
    expect(roblox.to(SAVE)).toHaveLength(0);
  });

  it('shows other kinds, and says when there are none', async () => {
    await ready();
    choose('Kind', 'Hair');
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('You have none of these'));
    const input = byName<HTMLInputElement>('Search your items');
    input.value = 'x';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing matches your search.'));
  });

  it('can try again when the list does not come', async () => {
    let broken = true;
    await open({ [OWNED]: (call: Call) => (broken ? status(500) : ROUTES[OWNED](call)) });
    await vi.waitFor(() => expect($$('dialog [role=alert]')).toHaveLength(1));
    broken = false;
    byName('Try again', $('dialog')).click();
    await vi.waitFor(() => expect($$('dialog [aria-pressed]')).toHaveLength(12));
  });

  it('is not there when signed out', async () => {
    page(PAGE);
    await run('wearMore', WHERE, ROUTES);
    await pause();
    expect($$('.rn')).toHaveLength(0);
  });
});
