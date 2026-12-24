import { describe, expect, it, vi } from 'vitest';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import type { Call } from '../../../support/roblox.ts';

const link = (kind: string, text: string) => `<a href="/users/9/friends#!/${kind}"><i></i><span class="label">${text}</span></a>`;
const HTML = `<div class="user-profile-header">${link('friends', '12 Friends')}${link('followers', '2.7M Followers')}${link('following', '1.2K+ Following')}</div>`;
const count = (value: number) => ({ count: value });
const FOLLOWS = 'friends /v1/user/following-exists';
const ROUTES = {
  'friends /v1/users/9/friends/count': count(12),
  'friends /v1/users/9/followers/count': count(2_712_345),
  'friends /v1/users/9/followings/count': count(1234),
  [FOLLOWS]: (call: Call) => ({
    followings: (call.body as { targetUserIds: number[] }).targetUserIds.map((userId) => ({ userId, isFollowed: true })),
  }),
};
const shown = () => $$('a span:not(.rn-replaced)').map(textOf);

async function open(me = 7, routes = {}) {
  if (me) signIn(me);
  page(HTML);
  return run('connections', 'https://www.roblox.com/users/9/profile', { ...ROUTES, ...routes });
}

describe('followers on a profile', () => {
  it('writes shortened numbers in full, and says who follows you', async () => {
    const { errors, stop } = await open();
    await vi.waitFor(() => expect(shown()).toEqual(['12 Friends', '2,712,345 Followers', '1,234 Following']));
    await vi.waitFor(() => expect(textOf($('.rn-shelf'))).toBe('Follows you'));
    expect(errors).toEqual([]);
    stop();
    expect(shown()).toEqual(['12 Friends', '2.7M Followers', '1.2K+ Following']);
    expect($$('.rn, .rn-replaced')).toHaveLength(0);
  });

  it('follows a number that Roblox fills in later', async () => {
    await open();
    await vi.waitFor(() => expect(shown()[1]).toBe('2,712,345 Followers'));
    const label = $('a[href$="followers"] .label');
    label.textContent = '5 Followers';
    await vi.waitFor(() => expect(shown()[1]).toBe('5 Followers'));
    label.textContent = '2.8M Followers';
    await vi.waitFor(() => expect(shown()[1]).toBe('2,712,345 Followers'));
  });

  it('waits for the link that Roblox adds later, and leaves other links alone', async () => {
    signIn();
    page(
      '<div class="user-profile-header"><a id="late"><span class="label">2.7M Followers</span></a><a href="/x"><b>1M</b></a></div>',
    );
    await run('connections', 'https://www.roblox.com/users/9/profile', ROUTES);
    await vi.waitFor(() => expect(textOf($('.rn-shelf'))).toBe('Follows you'));
    expect(shown()).toEqual(['2.7M Followers']);
    $('#late').setAttribute('href', '/users/9/friends#!/followers');
    await vi.waitFor(() => expect(shown()).toEqual(['2,712,345 Followers']));
  });

  it('says nothing when somebody does not follow you', async () => {
    const { roblox } = await open(7, { [FOLLOWS]: { followings: [{ userId: 9, isFollowed: false }] } });
    await vi.waitFor(() => expect(roblox.to(FOLLOWS)).toHaveLength(1));
    await vi.waitFor(() => expect(shown()[1]).toBe('2,712,345 Followers'));
    expect($$('.rn-shelf')).toHaveLength(0);
  });

  it.each([0, 9])('does not ask when signed out or on your own profile (%s)', async (me) => {
    const { roblox } = await open(me);
    await vi.waitFor(() => expect(shown()[1]).toBe('2,712,345 Followers'));
    expect(roblox.to(FOLLOWS)).toHaveLength(0);
  });
});
