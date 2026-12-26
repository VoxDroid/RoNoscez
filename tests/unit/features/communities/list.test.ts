import { describe, expect, it, vi } from 'vitest';
import type { Membership } from '../../../../src/api/users.ts';
import { places } from '../../../../src/features/communities/list.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';

const MINE = 'groups /v1/users/7/groups/roles';
const WHERE = 'https://www.roblox.com/communities/1/A';
const group = (id: number, memberCount: number, role: string, rank?: number) => ({
  group: { id, name: `C${id}`, memberCount },
  role: { name: role, rank },
});
const ROUTES = { [MINE]: { data: [group(1, 10, 'Member', 1), group(2, 500, 'Owner', 255), group(3, 90, 'Fan')] } };
const link = (id: number | string) =>
  `<a class="groups-list-item" href="/communities/${id}/x#!/about"><div class="group-list-item-info"><span>C</span><span>10 members</span></div></a>`;
const HTML = `<div class="groups-list-search"></div>
  <div class="groups-list-items-container"><div class="list">${[1, 2, 3, 99].map(link).join('')}<a class="groups-list-item">odd</a></div></div>`;
const orders = () => $$('a.groups-list-item').map((item) => item.style.order);
const roles = () => $$('a.groups-list-item').map((item) => textOf(item.querySelector('.rn-role')));
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(html = HTML, me = 7) {
  if (me) signIn(me);
  page(html);
  return run('communityList', WHERE, ROUTES);
}

describe('the list of your communities', () => {
  it('shows your role and keeps the order of Roblox at first', async () => {
    const { errors } = await open();
    await vi.waitFor(() => expect(roles()).toEqual(['• Member', '• Owner', '• Fan', '', '']));
    // A long role is cut off, so all of it is in the hint.
    expect($('.rn-role').title).toBe('Member');
    expect(orders()).toEqual(['', '', '', '', '']);
    // In a column after the search, where the sorting is first.
    const sorting = $('.rn-communities-sort');
    expect($('.groups-list-search').nextElementSibling).toBe(sorting.parentElement);
    expect([sorting.parentElement?.className, sorting.style.order]).toEqual(['rn rn-stack rn-communities-tools', '1']);
    expect(errors).toEqual([]);
  });

  it('sorts by members and by rank, and remembers it', async () => {
    const { vault } = await open();
    await vi.waitFor(() => byName('Sort'));
    choose('Sort', 'members');
    expect(orders()).toEqual(['2', '0', '1', '3', '3']);
    expect($('.list').className).toContain('rn-column');
    choose('Sort', 'rank');
    expect(orders()).toEqual(['1', '0', '2', '3', '3']);
    await vi.waitFor(async () => expect((await vault.view.get()).communities).toBe('rank'));
    choose('Sort', 'name');
    expect(orders()).toEqual(['', '', '', '', '']);
  });

  it('starts as it was left, also for entries that come later', async () => {
    await chrome.storage.local.set({ view: { communities: 'members' } });
    await open('<div class="groups-list-search"></div>');
    await vi.waitFor(() => expect(byName<HTMLSelectElement>('Sort').value).toBe('members'));
    page(`<div class="groups-list-items-container"><div>${link(3)}</div></div>`);
    await vi.waitFor(() => expect(orders()).toEqual(['1']));
  });

  it('ignores an order it does not know', async () => {
    await chrome.storage.local.set({ view: { communities: 'magic' } });
    await open();
    await vi.waitFor(() => expect(byName<HTMLSelectElement>('Sort').value).toBe('name'));
  });

  it('puts everything back when turned off', async () => {
    const { stop } = await open();
    await vi.waitFor(() => byName('Sort'));
    choose('Sort', 'members');
    stop();
    expect(orders()).toEqual(['', '', '', '', '']);
    expect($$('.rn, .rn-role, .rn-column')).toHaveLength(0);
  });

  it('has the whole name of a folder and of a role to read, where they are cut off', async () => {
    const name = 'A folder with a name that no list has room for';
    await chrome.storage.local.set({ folders: [{ name, ids: [1], closed: false }] });
    await open();
    await vi.waitFor(() => expect($('.rn-folder').title).toBe(name));
    expect($('.rn-role').title).toBe('Member');
    byName('Folders').click();
    expect($('dialog li.rn-row strong').title).toBe(name);
    expect($('dialog article strong').title).toBe('C1');
  });

  it('follows another tab in the window about folders', async () => {
    const { vault } = await open();
    await vi.waitFor(() => byName('Folders'));
    byName('Folders').click();
    await vault.folders.set([{ name: 'Elsewhere', ids: [2], closed: false }]);
    expect($$('dialog li.rn-row').map(textOf)).toEqual(['Elsewhere1 community']);
  });

  it('has nothing to sort or to file for somebody who is in no community', async () => {
    signIn(7);
    page(HTML);
    const { roblox, errors } = await run('communityList', WHERE, { [MINE]: { data: [] } });
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    await settle();
    expect($$('.rn, .rn-column')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('keeps Requests waiting below the sorting, whichever of the two answers first', async () => {
    const data = [{ id: 5, name: 'Club', memberCount: 12 }];
    const late = () => {
      let answer: (value: unknown) => void = () => undefined;
      const route = () => new Promise((resolve) => (answer = resolve));
      return { route, answer: (value: unknown) => answer(value) };
    };
    const roles = late();
    signIn(7);
    page(HTML);
    const { vault } = await run('communityList', WHERE, { [MINE]: roles.route, 'groups /v1/user/groups/pending': { data } }, {}, [
      'pendingCommunities',
    ]);
    await vi.waitFor(() => byName('1 request waiting'));
    roles.answer(ROUTES[MINE]);
    await vi.waitFor(() => byName('Sort'));
    const inOrder = () =>
      $$('.rn-communities-tools > *')
        .sort((a, b) => Number(a.style.order) - Number(b.style.order))
        .map((part) => part.className);
    const expected = ['rn rn-toolbar rn-communities-sort', 'rn rn-waiting'];
    expect(inOrder()).toEqual(expected);
    // Switched off and on, it comes back to the same place.
    for (const on of [false, true]) await vault.settings.update((saved) => ({ ...saved, pendingCommunities: { on } }));
    await vi.waitFor(() => expect(inOrder()).toEqual(expected));
    expect($$('.rn-communities-tools')).toHaveLength(1);
  });

  it('lists them by name in the window for folders, also when the list is sorted otherwise', async () => {
    const named = (id: number, name: string, memberCount: number) => ({
      group: { id, name, memberCount },
      role: { name: 'Fan' },
    });
    signIn(7);
    page(HTML);
    await run('communityList', WHERE, { [MINE]: { data: [named(1, 'Zoo', 9), named(2, 'ant', 1), named(3, 'Moon', 500)] } });
    await vi.waitFor(() => byName('Sort'));
    choose('Sort', 'members');
    byName('Folders').click();
    byName<HTMLInputElement>('Name of a new folder').value = 'A';
    byName('Add').click();
    expect($$('dialog article strong').map(textOf)).toEqual(['ant', 'Moon', 'Zoo']);
  });

  it('adds nothing when signed out', async () => {
    await open(HTML, 0);
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });

  it('adds nothing when the page is left while it reads what was saved', async () => {
    const { vault, roblox, stop } = await open('');
    let answer: (view: { folded: boolean; communities: string; shelf: string }) => void = () => undefined;
    vi.spyOn(vault.view, 'get').mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    page(HTML);
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    await settle();
    stop();
    answer({ folded: false, communities: 'rank', shelf: '' });
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });
});

it('puts the larger community first among equal ranks', () => {
  const one = (id: number, memberCount: number, rank: number): Membership => ({ id, name: '', memberCount, role: '', rank });
  expect([...places([one(1, 5, 1), one(2, 9, 1), one(3, 1, 2)], 'rank').keys()]).toEqual([3, 2, 1]);
});

it('shows each community with its picture and your role in the window for folders', async () => {
  signIn(7);
  page(HTML);
  const { errors } = await run('communityList', WHERE, {
    ...ROUTES,
    'thumbnails /v1/batch': (call: { body: unknown }) => ({
      data: (call.body as { requestId: string; type: string; targetId: number }[]).map(({ requestId, type, targetId }) => ({
        requestId,
        state: 'Completed',
        imageUrl: `https://tr.rbxcdn.com/${type}/${targetId}`,
      })),
    }),
  });
  await vi.waitFor(() => byName('Folders').click());
  expect(textOf($('dialog h2'))).toBe('Folders');
  byName<HTMLInputElement>('Name of a new folder').value = 'A';
  byName('Add').click();
  expect(textOf($('dialog h3'))).toBe('Communities');
  expect($$('dialog article .rn-row-text').map(textOf)).toEqual(['C1Member', 'C2Owner', 'C3Fan']);
  await vi.waitFor(() =>
    expect($$('dialog article img').map((img) => img.getAttribute('src'))).toEqual(
      [1, 2, 3].map((id) => `https://tr.rbxcdn.com/GroupIcon/${id}`),
    ),
  );
  expect(errors).toEqual([]);
});

describe('while something is searched for', () => {
  const SEARCH = HTML.replace('<div class="groups-list-search"></div>', '<div class="groups-list-search"><input></div>');
  const headings = () => $$('.rn-folder').map(textOf);
  const hidden = () => $$('a.groups-list-item.rn-row-off').length;
  const filed = () => $$('a.groups-list-item.rn-in-folder').length;
  const type = async (value: string) => {
    const input = $<HTMLInputElement>('.groups-list-search input');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };

  async function ready() {
    await chrome.storage.local.set({ folders: [{ name: 'Old', ids: [2, 3], closed: true }] });
    const running = await open(SEARCH);
    await vi.waitFor(() => expect(headings()).toEqual(['Old2']));
    await settle();
    return running;
  }

  it('leaves out folders and their headings, so that one in a closed folder is found', async () => {
    const { vault } = await ready();
    expect([hidden(), filed()]).toEqual([2, 2]);
    await type('c3');
    expect([headings(), hidden(), filed()]).toEqual([[], 0, 0]);
    expect(orders().slice(0, 4)).toEqual(['', '', '', '']);
    // What another tab changes does not bring them back either.
    await vault.folders.set([{ name: 'New', ids: [1], closed: true }]);
    expect([headings(), hidden()]).toEqual([[], 0]);
    // Spaces are no search.
    await type('  ');
    expect([headings(), hidden(), filed()]).toEqual([['New1'], 1, 1]);
  });

  it('is not listened for once turned off', async () => {
    const { vault } = await ready();
    await vault.settings.update((saved) => ({ ...saved, communityList: { on: false } }));
    await type('');
    expect([headings(), hidden(), filed()]).toEqual([[], 0, 0]);
  });
});
