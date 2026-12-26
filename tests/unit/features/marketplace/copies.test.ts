import { describe, expect, it, vi } from 'vitest';
import { h } from '../../../../src/core/dom.ts';
import { Watcher, type Where } from '../../../../src/core/watch.ts';
import { ownersPanel } from '../../../../src/features/marketplace/panels.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/catalog/100/x';
const PAGE = '<div id="asset-resale-data-container"></div>';
const DETAILS = 'catalog /v1/catalog/items/100/details';
const OWNERS = 'inventory /v2/assets/100/owners';
const PEOPLE = 'users /v1/users';
const LOOK = 'See who owns this';
const limited = (...itemRestrictions: string[]) => ({ id: 100, itemType: 'Asset', name: 'Hat', itemRestrictions });
const copy = (serialNumber: number | null, owner: number | null, type = 'User') => ({
  serialNumber,
  owner: owner && { id: owner, type },
  updated: '2020-06-01T12:00:00Z',
});
const PAGES: Record<string, object> = {
  Asc: { data: [copy(0, 1), copy(1234, 2), copy(3, null), copy(4, 9), copy(5, 1)], nextPageCursor: 'p2' },
  'Asc p2': { data: [copy(6, 2), copy(7, 5, 'Group')], nextPageCursor: null },
  Desc: { data: [copy(99, null)], nextPageCursor: 'same' },
  'Desc same': { data: [copy(98, 1)], nextPageCursor: 'same' },
};
const owners = ({ url }: Call) =>
  PAGES[[url.searchParams.get('sortOrder'), url.searchParams.get('cursor')].filter(Boolean).join(' ')];
// Roblox does not know number 9 any more.
const people = ({ body }: Call) => ({
  data: (body as { userIds: number[] }).userIds
    .filter((id) => id !== 9)
    .map((id) => ({ id, name: `u${id}`, displayName: `User ${id}` })),
});
const ROUTES = { [DETAILS]: limited('Limited'), [OWNERS]: owners, [PEOPLE]: people };
const rows = () => $$('.rn-item-owners article').map((row) => [textOf($('a', row)), textOf($('.rn-row-side', row))]);
const note = () => textOf($('.rn-item-owners .rn-note'));
const pause = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(routes: Record<string, unknown> = {}) {
  signIn();
  page(PAGE);
  const running = await run('itemOwners', WHERE, { ...ROUTES, ...routes });
  await vi.waitFor(() => byName(LOOK));
  expect(running.roblox.to(OWNERS)).toHaveLength(0);
  byName(LOOK).click();
  return running;
}

describe('the owners of a limited item', () => {
  it('lists those who show it, and counts the others', async () => {
    const { roblox, errors } = await open();
    await vi.waitFor(() =>
      expect(rows()).toEqual([
        ['User 1', 'Since Jun 1, 2020'],
        ['User 2', '#1,234Since Jun 1, 2020'],
        ['User 1', '#5Since Jun 1, 2020'],
      ]),
    );
    expect(note()).toBe('2 of 5 copies belong to people who keep that private.');
    byName('Read more').click();
    await vi.waitFor(() => expect(rows()).toHaveLength(4));
    expect(note()).toBe('3 of 7 copies belong to people who keep that private.');
    expect(byName('Read more').hidden).toBe(true);
    // Somebody whose name is known is not asked for again.
    expect(roblox.to(PEOPLE).map(({ body }) => (body as { userIds: number[] }).userIds)).toEqual([[1, 2, 9]]);
    expect(errors).toEqual([]);
  });

  it('shows twelve at a time, and adds what is read later below', async () => {
    const many = Array.from({ length: 15 }, (_, index) => copy(index, 1));
    const answers: Record<string, object> = {
      first: { data: many, nextPageCursor: 'p2' },
      p2: { data: [copy(20, null)], nextPageCursor: 'p3' },
      p3: { data: [copy(21, 2)], nextPageCursor: null },
    };
    await open({ [OWNERS]: ({ url }: Call) => answers[url.searchParams.get('cursor') ?? 'first'] });
    await vi.waitFor(() => expect(rows()).toHaveLength(12));
    byName('Show more').click();
    expect(rows()).toHaveLength(15);
    byName('Read more').click();
    // Nobody new shows it, and what is there stays.
    await vi.waitFor(() => expect(note()).toBe('1 of 16 copies belongs to somebody who keeps that private.'));
    expect(rows()).toHaveLength(15);
    expect($$('.rn-item-owners .rn-empty')).toHaveLength(0);
    await vi.waitFor(() => expect(byName('Read more').disabled).toBe(false));
    byName('Read more').click();
    await vi.waitFor(() => expect(rows()).toHaveLength(16));
  });

  it('takes away the word about nobody when somebody comes', async () => {
    await open({ [OWNERS]: ({ url }: Call) => (url.searchParams.get('cursor') ? PAGES['Asc'] : PAGES['Desc']) });
    await vi.waitFor(() => expect($$('.rn-item-owners .rn-empty')).toHaveLength(1));
    byName('Read more').click();
    await vi.waitFor(() => expect(rows()).toHaveLength(3));
    expect($$('.rn-item-owners .rn-empty')).toHaveLength(0);
  });

  it('shares one panel with the friends who own it, whichever of the two is on', async () => {
    signIn();
    page(PAGE);
    const { stop } = await run('itemOwners', WHERE, ROUTES, {}, ['friendsOwn']);
    await vi.waitFor(() => expect($$('.rn-ownership .rn-panel-actions button')).toHaveLength(2));
    expect($$('.rn-ownership')).toHaveLength(1);
    expect($('.rn-item-panels > .rn-ownership').style.order).toBe('2');
    stop();
    expect($$('.rn')).toHaveLength(0);
  });

  it('stays one panel when Roblox drew what it stands by again in the meantime', async () => {
    page(PAGE);
    const watcher = new Watcher(document);
    const { signal } = new AbortController();
    const chart = '#asset-resale-data-container';
    const place = (node: Element, where: Where, anchor: Element) =>
      watcher.keep(node, where, anchor, signal, anchor.matches(chart) ? chart : undefined);
    const anchor = $(chart);
    ownersPanel(place, anchor, 'Owners');
    anchor.replaceWith(h('div', { id: 'asset-resale-data-container' }));
    await vi.waitFor(() => expect($(chart).previousElementSibling).toBe($('.rn-item-panels')));
    // Who waited for an answer still holds the old one.
    ownersPanel(place, anchor, 'Owners');
    expect($$('.rn-ownership')).toHaveLength(1);
    expect($(chart).previousElementSibling).toBe($('.rn-item-panels'));
  });

  it('starts at the other end when asked, and says when nobody shows it', async () => {
    await open();
    await vi.waitFor(() => expect(rows()).toHaveLength(3));
    choose('Sort', 'Desc');
    await vi.waitFor(() => expect(textOf($('.rn-item-owners'))).toContain('Nobody here shows what they own.'));
    byName('Read more').click();
    await vi.waitFor(() => expect(rows()).toHaveLength(1));
    // The same page again would never end.
    expect(byName('Read more').hidden).toBe(true);
  });

  it('drops the answer that was on its way when the order changes', async () => {
    const waiting: (() => void)[] = [];
    await open({
      [OWNERS]: (call: Call) =>
        call.url.searchParams.get('sortOrder') === 'Asc'
          ? new Promise((resolve) => waiting.push(() => resolve(PAGES['Asc'])))
          : owners(call),
    });
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    choose('Sort', 'Desc');
    waiting[0]?.();
    await vi.waitFor(() => expect(note()).toContain('1 of 1'));
    await pause();
    expect(rows()).toHaveLength(0);
  });

  it('drops the names that come too late as well', async () => {
    const waiting: (() => void)[] = [];
    await open({ [PEOPLE]: (call: Call) => new Promise((resolve) => waiting.push(() => resolve(people(call)))) });
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    choose('Sort', 'Desc');
    waiting[0]?.();
    await vi.waitFor(() => expect(note()).toContain('1 of 1'));
    await pause();
    expect(rows()).toHaveLength(0);
  });

  it('can try again', async () => {
    let broken = true;
    await open({ [OWNERS]: (call: Call) => (broken ? status(500) : owners(call)) });
    await vi.waitFor(() => expect($$('.rn-item-owners [role=alert]')).toHaveLength(1));
    broken = false;
    byName('Try again').click();
    await vi.waitFor(() => expect(rows()).toHaveLength(3));
    expect($$('.rn-item-owners [role=alert]')).toHaveLength(0);
  });

  describe('for the keyboard', () => {
    const press = (name: string) => {
      byName(name).focus();
      byName(name).click();
    };
    const start = async (routes: Record<string, unknown> = {}) => {
      signIn();
      page(PAGE);
      await run('itemOwners', WHERE, { ...ROUTES, ...routes });
      await vi.waitFor(() => byName(LOOK));
      press(LOOK);
    };
    const links = () => $$('.rn-item-owners article a');
    const pages = (answers: Record<string, object>) => ({
      [OWNERS]: ({ url }: Call) => answers[url.searchParams.get('cursor') ?? 'first'],
    });

    it('goes on at the sort box after the first press, and at the first new owner after Read more', async () => {
      await start();
      expect(document.activeElement).toBe(byName('Sort'));
      await vi.waitFor(() => expect(links()).toHaveLength(3));
      expect(document.activeElement).toBe(byName('Sort'));
      press('Read more');
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      await vi.waitFor(() => expect(links()).toHaveLength(4));
      await vi.waitFor(() => expect(document.activeElement).toBe(links()[3]));
      // The answer can be late: somebody who has scrolled on is not pulled back.
      expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
      focus.mockRestore();
    });

    it('stays on Read more when nobody new shows it, and goes to the sort box at the end', async () => {
      await start(
        pages({
          first: { data: [copy(1, 1)], nextPageCursor: 'p2' },
          p2: { data: [copy(2, null)], nextPageCursor: 'p3' },
          p3: { data: [copy(3, null)], nextPageCursor: null },
        }),
      );
      await vi.waitFor(() => expect(links()).toHaveLength(1));
      press('Read more');
      await vi.waitFor(() => expect(note()).toContain('1 of 2'));
      expect(document.activeElement).toBe(byName('Read more'));
      byName('Read more').click();
      await vi.waitFor(() => expect(note()).toContain('2 of 3'));
      expect(document.activeElement).toBe(byName('Sort'));
    });

    it('goes to Try again after a failure, and on to the owners from there', async () => {
      let broken = false;
      await start({ [OWNERS]: (call: Call) => (broken ? status(500) : owners(call)) });
      await vi.waitFor(() => expect(links()).toHaveLength(3));
      broken = true;
      press('Read more');
      await vi.waitFor(() => expect(document.activeElement).toBe(byName('Try again')));
      broken = false;
      press('Try again');
      await vi.waitFor(() => expect(document.activeElement).toBe(links()[3]));
    });

    it('stays on Read more after a failure that trying again cannot help', async () => {
      let broken = false;
      await start({ [OWNERS]: (call: Call) => (broken ? status(403) : owners(call)) });
      await vi.waitFor(() => expect(links()).toHaveLength(3));
      broken = true;
      press('Read more');
      await vi.waitFor(() => expect($$('.rn-item-owners [role=alert]')).toHaveLength(1));
      expect(document.activeElement).toBe(byName('Read more'));
    });

    it('is left alone when it went somewhere else in the meantime', async () => {
      await start();
      await vi.waitFor(() => expect(links()).toHaveLength(3));
      press('Read more');
      byName('Sort').focus();
      await vi.waitFor(() => expect(links()).toHaveLength(4));
      expect(document.activeElement).toBe(byName('Sort'));
    });
  });

  it.each([
    ['an item that is not limited', WHERE, { [DETAILS]: limited() }, true],
    ['a limited item of another creator, which Roblox keeps to itself', WHERE, { [DETAILS]: limited('Collectible') }, true],
    ['a bundle', 'https://www.roblox.com/bundles/100/x', {}, true],
    ['somebody who is not signed in', WHERE, {}, false],
  ])('is not there for %s', async (_, where, routes, signedIn) => {
    if (signedIn) signIn();
    page(PAGE);
    const { roblox } = await run('itemOwners', where, { ...ROUTES, ...routes });
    await pause();
    expect($$('.rn')).toHaveLength(0);
    expect(roblox.to(OWNERS)).toHaveLength(0);
  });
});
