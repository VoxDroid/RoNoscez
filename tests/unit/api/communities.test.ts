import { describe, expect, it } from 'vitest';
import { gone, ISO, MINUTE, setup } from './harness.ts';

const ROLES = 'groups /v1/groups/7/roles';
const PENDING = 'groups /v1/user/groups/pending';

describe('the ranks of a community', () => {
  const role = (name: string, rank: number, extra: object = {}) => ({ name, rank, ...extra });
  const names = async (roles: object[]) => {
    const { api } = setup({ [ROLES]: { roles } });
    return (await api.communities.ranks(7)).map((entry) => entry.name);
  };

  it('are listed the highest first, without the one for visitors', async () => {
    expect(await names([role('Member', 1), role('Guest', 0), role('Owner', 255), role('Admin', 200)])).toEqual([
      'Owner',
      'Admin',
      'Member',
    ]);
  });

  it('leave out the base role when another role has its rank, as it counts everybody again', async () => {
    expect(await names([role('Base', 1, { isBase: true }), role('Member', 1), role('Owner', 255)])).toEqual(['Owner', 'Member']);
  });

  it('keep the base role when nearly everybody is only in that one', async () => {
    const base = role('Member', 1, { isBase: true, memberCount: 1000 });
    expect(await names([base, role('Helper', 1, { memberCount: 6 })])).toEqual(['Member', 'Helper']);
    expect(await names([base, role('Fans', 1, { memberCount: 990 }), role('Helper', 1, { memberCount: 6 })])).toEqual([
      'Fans',
      'Helper',
    ]);
  });

  it('keep the base role when it is the only one of its rank', async () => {
    expect(await names([role('Base', 1, { isBase: true }), role('Owner', 255)])).toEqual(['Owner', 'Base']);
  });

  it('keep two ordinary roles of the same rank', async () => {
    expect(await names([role('Red', 5), role('Blue', 5)])).toEqual(['Red', 'Blue']);
  });

  it('have no members and are not the base unless Roblox says so, and odd ones are dropped', async () => {
    const { api, asked } = setup({
      [ROLES]: { roles: [role('Member', 1), { name: 'odd' }, role('VIP', 2, { memberCount: 4 })] },
    });
    expect(await api.communities.ranks(7)).toEqual([
      { name: 'VIP', rank: 2, memberCount: 4, isBase: false },
      { name: 'Member', rank: 1, memberCount: 0, isBase: false },
    ]);
    expect(asked()).toEqual(['GET https://groups.roblox.com/v1/groups/7/roles']);
  });

  it('are kept for five minutes', async () => {
    const { api, asked, wait } = setup({ [ROLES]: { roles: [] } });
    await api.communities.ranks(7);
    wait(5 * MINUTE - 1);
    await api.communities.ranks(7);
    expect(asked()).toHaveLength(1);
    wait(1);
    await api.communities.ranks(7);
    expect(asked()).toHaveLength(2);
  });
});

describe('the communities that you asked to join', () => {
  it('reads them and skips odd ones', async () => {
    const { api, asked, wait } = setup({ [PENDING]: { data: [{ id: 1, name: 'Club', memberCount: 3 }, { id: 2 }] } });
    expect(await api.communities.pending()).toEqual([
      { id: 1, name: 'Club', memberCount: 3, description: '', owner: null, publicEntryAllowed: false },
    ]);
    wait(MINUTE - 1);
    await api.communities.pending();
    expect(asked()).toEqual(['GET https://groups.roblox.com/v1/user/groups/pending']);
    wait(1);
    await api.communities.pending();
    expect(asked()).toHaveLength(2);
  });
});

describe('a community', () => {
  const read = async (extra: object) => {
    const { api } = setup({ 'groups /v1/groups/7': { id: 7, name: 'Club', memberCount: 3, ...extra } });
    return api.communities.get(7);
  };

  it('comes with its description, its owner and whether anyone may join', async () => {
    const owner = { userId: 5, displayName: 'Ann', username: 'ann' };
    expect(await read({ description: 'We build.', owner, publicEntryAllowed: true })).toMatchObject({
      description: 'We build.',
      owner: { userId: 5, displayName: 'Ann' },
      publicEntryAllowed: true,
    });
  });

  it.each([
    ['it was left behind', { description: null, owner: null, publicEntryAllowed: null }],
    ['Roblox says odd things', { description: 1, owner: { displayName: 'Ann' }, publicEntryAllowed: 'yes' }],
  ])('has no description, no owner and is closed when %s', async (_, extra) => {
    expect(await read(extra)).toMatchObject({ description: '', owner: null, publicEntryAllowed: false });
  });
});

it('reads at most ten pages of experiences and says that there is more', async () => {
  let page = 0;
  const work = () => ({ id: ++page, name: 'W', rootPlace: { id: 1 }, created: ISO, updated: ISO });
  const { api, asked } = setup({ 'games /v2/groups/7/games': () => ({ data: [work()], nextPageCursor: `p${page}` }) });
  const found = await api.communities.experiences(7);
  expect(asked()).toHaveLength(10);
  expect([found.data.length, found.complete]).toEqual([10, false]);
});

it('asks nothing for somebody who has left', async () => {
  const { api, asked } = setup({});
  await expect(api.communities.ranks(7, gone())).rejects.toMatchObject({ name: 'AbortError' });
  await expect(api.communities.pending(gone())).rejects.toMatchObject({ name: 'AbortError' });
  expect(asked()).toEqual([]);
});
