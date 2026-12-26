import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('requests to join that are waiting', () => {
  const open = async (data: unknown[], me = 7) => {
    if (me) signIn(me);
    page('<div class="groups-list-search"></div>');
    return run('pendingCommunities', 'https://www.roblox.com/communities', { 'groups /v1/user/groups/pending': { data } });
  };

  it('lists them after a press', async () => {
    const { errors } = await open([{ id: 5, name: 'Club', memberCount: 12 }]);
    await vi.waitFor(() => byName('1 request waiting').click());
    expect(textOf($('dialog article'))).toBe('Club12 members');
    expect($('dialog a').getAttribute('href')).toBe('/communities/5/about');
    expect(errors).toEqual([]);
  });

  it('says nothing when there are none', async () => {
    const { roblox } = await open([]);
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });

  it('does not ask when signed out', async () => {
    const { roblox } = await open([], 0);
    await settle();
    expect(roblox.calls).toHaveLength(0);
  });
});

describe('finding a member', () => {
  const ROUTES = {
    'users /v1/usernames/users': { data: [{ id: 9, name: 'ann', displayName: 'Ann' }] },
    'groups /v1/users/9/groups/roles': { data: [{ group: { id: 33, name: 'C' }, role: { name: 'Staff', rank: 5 } }] },
  };
  const open = async (routes = {}) => {
    page('<div class="group-profile-header"></div>');
    const running = await run('communityMember', 'https://www.roblox.com/communities/33/C', { ...ROUTES, ...routes });
    await vi.waitFor(() => byName('Find a member').click());
    return running;
  };
  const type = async (name: string) => {
    const input = byName<HTMLInputElement>('Username');
    input.value = name;
    input.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 510));
  };
  const answer = () => textOf($('dialog .rn-dialog-body > :last-child'));

  it('says which role somebody has', async () => {
    const { roblox, errors } = await open();
    await type('@ann');
    await vi.waitFor(() => expect(answer()).toBe('Ann@annStaff'));
    expect(roblox.calls[0]?.body).toEqual({ usernames: ['ann'], excludeBannedUsers: false });
    expect(errors).toEqual([]);
  });

  it('says when somebody is not in it, and when there is nobody', async () => {
    const { roblox } = await open({ 'groups /v1/users/9/groups/roles': { data: [] } });
    await type('ann');
    await vi.waitFor(() => expect(answer()).toBe('Ann@annNot in this community'));
    roblox.routes['users /v1/usernames/users'] = { data: [] };
    await type('bob');
    await vi.waitFor(() => expect(answer()).toBe('Nobody has this username.'));
  });

  it('does not ask about names that cannot be, and stops when it is closed', async () => {
    const { roblox } = await open();
    await type('an');
    expect(roblox.calls).toHaveLength(0);
    expect(answer()).toContain('Type a full username');
    byName('Close', $('dialog')).click();
    expect($$('dialog')).toHaveLength(0);
  });
});
