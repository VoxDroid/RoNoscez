import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';

const roles = (id: number) => `groups /v2/users/${id}/groups/roles`;
const community = (id: number, name: string, role = 'Member') => ({
  group: { id, name, memberCount: 1200 },
  role: { name: role },
});
const ROUTES = {
  [roles(7)]: { data: [community(1, 'Club'), community(2, 'Studio')] },
  [roles(42)]: { data: [community(3, 'Other'), community(2, 'Studio', 'Owner')] },
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(routes: Record<string, unknown> = ROUTES, me = 7) {
  if (me) signIn(me);
  page('<div class="user-profile-header"></div>');
  return run('sharedCommunities', 'https://www.roblox.com/users/42/profile', routes);
}

describe('communities in common', () => {
  it('counts and lists them, with the role of the other person', async () => {
    const { errors } = await open();
    await vi.waitFor(() => expect(textOf($('.rn-shelf'))).toBe('1 community in common'));
    byName('1 community in common').click();
    expect(
      $$('dialog article').map((row) => [textOf($('a', row)), textOf($('p', row)), $('a', row).getAttribute('href')]),
    ).toEqual([['Studio', 'Owner · 1,200 members', '/communities/2/community']]);
    expect(errors).toEqual([]);
  });

  it('says nothing when there are none', async () => {
    const { roblox } = await open({ ...ROUTES, [roles(42)]: { data: [community(3, 'Other')] } });
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(2));
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });

  it.each([
    ['signed out', 0],
    ['on your own profile', 42],
  ])('asks nothing %s', async (_, me) => {
    const { roblox } = await open(ROUTES, me);
    await settle();
    expect(roblox.calls).toEqual([]);
  });
});
