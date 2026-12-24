import * as fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOST, READING, same, wearing } from '../../../../src/features/marketplace/wear.ts';
import { $, $$, byName, choose, page, run, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const NOW = 'avatar /v2/avatar/avatar';
const SAVE = 'avatar /v2/avatar/set-wearing-assets';
const OWNED = 'avatar /v1/avatar-inventory';
const OWNER = 'users /v1/users/authenticated';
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
  [OWNER]: { id: 7 },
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
const alertText = () => textOf($('dialog [role=alert]'));
const save = () => byName('Save to my avatar');
const pause = () => new Promise((resolve) => setTimeout(resolve, 10));
let reload: ReturnType<typeof vi.fn>;

beforeEach(() => {
  reload = vi.fn();
  vi.spyOn(window.location, 'reload').mockImplementation(reload as () => void);
});

async function open(routes = {}) {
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
      fc.property(now, fc.array(fc.integer({ min: 1, max: 90 }), { maxLength: 40, size: 'max' }), (things, chosen) => {
        const before = things.map(([id, kind, meta]) => ({ id, name: '', assetType: { id: kind }, meta }));
        const others = before.filter(({ assetType }) => ![8, 41, 42, 43, 44, 45, 46, 47].includes(assetType.id));
        const saved = wearing(before, chosen);
        const how = new Map(before.map(({ id, meta }) => [id, meta]));
        expect(saved.slice(0, others.length).map(({ id }) => id)).toEqual(others.map(({ id }) => id));
        expect(saved.slice(others.length).map(({ id }) => id)).toEqual([...new Set(chosen)].slice(0, MOST));
        for (const { id, meta } of saved) expect(meta).toBe(how.get(id));
      }),
    );
  });
});

describe('whether two avatars are the same', () => {
  it('does not mind the order', () => {
    expect(same(WORN, [...WORN].reverse())).toBe(true);
    expect(same(WORN, WORN.slice(1))).toBe(false);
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

  it('saves with one request, and loads the page again', async () => {
    const { roblox } = await ready();
    tile('Hat 100').click();
    save().click();
    // Nothing that is pressed now makes a difference to what is sent.
    expect(save().disabled).toBe(true);
    expect($('.rn-worn').parentElement?.inert).toBe(true);
    byName(TITLE).click();
    expect($$('dialog')).toHaveLength(1);
    save().click();
    byName('Take off Thing 2').click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(roblox.to(SAVE).map((call) => call.body)).toEqual([
      { assets: [{ id: 1 }, { id: 5, meta: { order: 9 } }, { id: 2 }, { id: 3 }, { id: 4, meta: HAIR }, { id: 100 }] },
    ]);
    expect($$('dialog[open]')).toHaveLength(0);
  });

  it.each([
    ['clothes were put on', { assets: [...WORN, asset(6, 12)] }, 7],
    ['a hat was put on', { assets: [...WORN, asset(6, 8)] }, 7],
    ['something was moved', { assets: [...WORN.slice(0, 4), asset(5, 67, { order: 10 })] }, 7],
    ['Roblox leaves something out', { assets: WORN.slice(1) }, 7],
    ['Roblox says there is nothing', { assets: [] }, 7],
    ['somebody else signed in', { assets: WORN }, 8],
  ])('saves nothing when %s in the meantime, and shows what is worn now', async (_, later, user) => {
    let now: unknown = { assets: WORN };
    let owner = 7;
    const { roblox } = await ready({ [NOW]: () => now, [OWNER]: () => ({ id: owner }) });
    tile('Hat 100').click();
    now = later;
    owner = user;
    save().click();
    await vi.waitFor(() => expect(alertText()).toContain('Nothing was saved, because your avatar or account changed'));
    expect(roblox.to(SAVE)).toHaveLength(0);
    expect(worn()).not.toContain('Hat 100');
    expect(alertText()).toContain('Here is what you wear now.');
    byName('Close', $('dialog')).click();
    await pause();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ['a thing without a number', { assets: [...WORN, { name: 'broken' }] }],
    ['no list', {}],
  ])('saves nothing when Roblox answers with %s', async (_, odd) => {
    let answers: unknown[] = [];
    const { roblox } = await ready({ [NOW]: () => answers.shift() ?? { assets: WORN } });
    tile('Hat 100').click();
    answers = [odd];
    save().click();
    await vi.waitFor(() => expect(alertText()).toContain('Nothing was saved, because Roblox did not answer as it should'));
    expect(roblox.to(SAVE)).toHaveLength(0);
  });

  it.each([
    ['says no', { success: false }, 'Roblox did not accept all of this.'],
    ['leaves something out', { success: true, invalidAssetIds: [100] }, 'Roblox did not accept all of this.'],
    ['breaks', status(500), 'Roblox did not say whether this was saved.'],
    ['says something odd', { hello: 1 }, 'Roblox did not say whether this was saved.'],
  ])('shows what is worn after all when Roblox %s, and loads the page again after closing', async (_, answer, text) => {
    let now = WORN;
    const { roblox } = await ready({
      [NOW]: () => ({ assets: now }),
      [SAVE]: () => {
        // Roblox took one thing off, and did not put the other one on.
        now = WORN.filter(({ id }) => id !== 2);
        return answer;
      },
    });
    tile('Hat 100').click();
    byName('Take off Thing 2').click();
    save().click();
    await vi.waitFor(() => expect(alertText()).toContain(text));
    expect(worn()).toEqual(['Thing 3', 'Thing 4']);
    expect(roblox.to(SAVE)).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
    byName('Close', $('dialog')).click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it.each([
    ['is busy', 429, 1],
    ['says that nobody is signed in', 401, 1],
    ['does not allow it', 403, 2],
  ])('knows that nothing was saved when Roblox %s', async (_, code, times) => {
    const { roblox } = await ready({ [SAVE]: status(code) });
    tile('Hat 100').click();
    save().click();
    await vi.waitFor(() => expect(alertText()).toContain('Nothing was saved, because Roblox did not answer as it should.'));
    expect(roblox.to(SAVE)).toHaveLength(times);
    byName('Close', $('dialog')).click();
    await pause();
    expect(reload).not.toHaveBeenCalled();
  });

  it('looks again who is signed in before it tries again with a new token', async () => {
    let owner = 7;
    const { roblox } = await ready({
      [OWNER]: () => ({ id: owner }),
      [SAVE]: () => {
        owner = 8;
        return status(403, { 'x-csrf-token': 'of somebody else' });
      },
    });
    tile('Hat 100').click();
    save().click();
    await vi.waitFor(() => expect(alertText()).toContain('your avatar or account changed'));
    expect(roblox.to(SAVE)).toHaveLength(1);
  });

  it('gets a new token when it needs one', async () => {
    let turns = 0;
    const { roblox } = await ready({
      [SAVE]: () => (++turns === 1 ? status(403, { 'x-csrf-token': 'new' }) : { success: true }),
    });
    tile('Hat 100').click();
    save().click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(roblox.to(SAVE)).toHaveLength(2);
    expect(roblox.to(NOW)).toHaveLength(3);
  });

  it('tells each time only what happened that time', async () => {
    let now: unknown = { assets: WORN };
    let answer: unknown = { success: false };
    const { roblox } = await ready({ [NOW]: () => now, [SAVE]: () => answer });
    tile('Hat 100').click();
    save().click();
    await vi.waitFor(() => expect(alertText()).toContain('Roblox did not accept all of this.'));
    await vi.waitFor(() => tile('Hat 100').click());
    now = {};
    answer = { success: true };
    save().click();
    await vi.waitFor(() => expect(alertText()).toContain('Nothing was saved, because Roblox did not answer'));
    // What is worn cannot be shown, so it does not say that it is.
    await vi.waitFor(() => expect($$('dialog .rn-empty')).toHaveLength(1));
    expect(alertText()).not.toContain('Here is what you wear now.');
    expect(roblox.to(SAVE)).toHaveLength(1);
    byName('Close', $('dialog')).click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it('sends nothing when it is closed before the check is done', async () => {
    let answer: (value: unknown) => void = () => undefined;
    let slow = false;
    const wait = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    const { roblox } = await ready({ [NOW]: () => (slow ? wait() : { assets: WORN }) });
    tile('Hat 100').click();
    slow = true;
    save().click();
    byName('Close', $('dialog')).click();
    answer({ assets: WORN });
    await pause();
    expect($$('.rn-toast')).toHaveLength(0);
    expect(roblox.to(SAVE)).toHaveLength(0);
    expect(reload).not.toHaveBeenCalled();
    slow = false;
    byName(TITLE).click();
    await vi.waitFor(() => expect($$('dialog [aria-pressed]')).toHaveLength(12));
  });

  describe('closed while it is being saved', () => {
    async function leave() {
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
      byName(TITLE).click();
      expect($$('dialog[open]')).toHaveLength(0);
      return finish;
    }

    it('is not cut off, and the page loads again after it', async () => {
      const finish = await leave();
      finish({ success: true });
      await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
      expect($$('.rn-toast')).toHaveLength(0);
    });

    it('says what went wrong before the page loads again', async () => {
      const finish = await leave();
      vi.useFakeTimers();
      finish({ success: false });
      await vi.advanceTimersByTimeAsync(1000);
      expect($$('.rn-toast').map(textOf)).toEqual(['Roblox did not accept all of this.']);
      // The page is about to go, and a window with it.
      byName(TITLE).click();
      expect($$('dialog[open]')).toHaveLength(0);
      expect(reload).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(READING);
      expect(reload).toHaveBeenCalledOnce();
    });

    it('says so when Roblox wanted a new token, because it is not tried again', async () => {
      const finish = await leave();
      finish(status(403, { 'x-csrf-token': 'new' }));
      await vi.waitFor(() => expect($$('.rn-toast').map(textOf).join()).toContain('Nothing was saved'));
      expect(reload).not.toHaveBeenCalled();
    });

    it('leaves a page alone that was opened while the message was on the screen', async () => {
      const finish = await leave();
      const before = location.href;
      vi.useFakeTimers();
      finish({ success: false });
      await vi.advanceTimersByTimeAsync(100);
      history.replaceState(null, '', '/home');
      await vi.advanceTimersByTimeAsync(READING);
      history.replaceState(null, '', before);
      expect(reload).not.toHaveBeenCalled();
      byName(TITLE).click();
      expect($$('dialog[open]')).toHaveLength(1);
    });

    it('leaves another page alone', async () => {
      const finish = await leave();
      const before = location.href;
      history.replaceState(null, '', '/home');
      finish({ success: true });
      await pause();
      expect(reload).not.toHaveBeenCalled();
      history.replaceState(null, '', before);
    });
  });

  it('does not mind being closed while the list is still loading', async () => {
    const { errors } = await open({ [OWNED]: () => new Promise(() => undefined) });
    await vi.waitFor(() => expect(worn()).toHaveLength(3));
    choose('Kind', 'Hair');
    byName('Close', $('dialog')).click();
    await pause();
    expect($$('dialog [role=alert]')).toHaveLength(0);
    expect(errors).toEqual([]);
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
    await vi.waitFor(() => expect($$('dialog .rn-empty')).toHaveLength(1));
    broken = false;
    byName('Try again', $('dialog')).click();
    await vi.waitFor(() => expect($$('dialog [aria-pressed]')).toHaveLength(12));
  });
});
