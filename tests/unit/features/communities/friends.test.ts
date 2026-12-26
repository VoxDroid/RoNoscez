import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const FRIENDS = 'friends /v1/users/7/friends/find';
const of = (id: number) => `groups /v1/users/${id}/groups/roles`;
const isIn = (id: number, role: string) => ({
  data: [{ group: { id, name: 'Name', memberCount: 5 }, role: { name: role, rank: 1 } }],
});
const ROUTES = {
  [FRIENDS]: { PageItems: [1, 2, 3].map((id) => ({ id })) },
  [of(1)]: isIn(33, 'Staff'),
  [of(2)]: isIn(44, 'Owner'),
  [of(3)]: () => status(403),
  'users /v1/users': { data: [{ id: 1, name: 'ann', displayName: 'Ann' }] },
};
const NAME = 'Friends in here';

async function open(routes: Record<string, unknown> = {}, me = 7) {
  if (me) signIn(me);
  page('<div class="group-profile-header"></div>');
  return run('communityFriends', 'https://www.roblox.com/communities/33/Name', { ...ROUTES, ...routes });
}
const body = () => textOf($('dialog .rn-dialog-body'));

describe('friends in a community', () => {
  it('asks after a press, and shows who is in it as what', async () => {
    const { roblox, errors } = await open();
    await vi.waitFor(() => byName(NAME));
    expect(roblox.calls).toHaveLength(0);
    byName(NAME).click();
    await vi.waitFor(() => expect($$('dialog article').map(textOf)).toEqual(['Ann@annStaff']));
    expect(body()).toContain('1 of your 3 friends is in this community.');
    expect(body()).toContain('1 friend keeps this private.');
    expect(errors).toEqual([]);
  });

  it('knows the answers when it is opened again', async () => {
    const { roblox } = await open();
    await vi.waitFor(() => byName(NAME).click());
    await vi.waitFor(() => expect($$('dialog article')).toHaveLength(1));
    byName('Close', $('dialog')).click();
    byName(NAME).click();
    await vi.waitFor(() => expect($$('dialog article')).toHaveLength(1));
    expect(roblox.to(of(1))).toHaveLength(1);
  });

  it('says when nobody is', async () => {
    await open({ [of(1)]: { data: [] } });
    await vi.waitFor(() => byName(NAME).click());
    await vi.waitFor(() => expect(body()).toContain('None of your friends are in this community, as far as Roblox says.'));
  });

  it('stops asking when it is closed', async () => {
    const { errors } = await open({ [of(1)]: () => new Promise(() => undefined) });
    await vi.waitFor(() => byName(NAME).click());
    byName('Close', $('dialog')).click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect($$('dialog')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('is not there when signed out', async () => {
    await open({}, 0);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect($$('.rn')).toHaveLength(0);
  });
});
