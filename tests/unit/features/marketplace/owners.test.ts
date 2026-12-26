import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const FRIENDS = 'friends /v1/users/7/friends/find';
const owns = (id: number) => `inventory /v1/users/${id}/items/Asset/9/is-owned`;
const yes = () => new Response('true');
const no = () => new Response('false');
const ROUTES = {
  [FRIENDS]: { PageItems: [1, 2, 3, 4].map((id) => ({ id })) },
  [owns(1)]: no,
  [owns(2)]: yes,
  [owns(3)]: () => status(403),
  [owns(4)]: () => status(400),
  'users /v1/users': { data: [{ id: 2, name: 'bob', displayName: 'Bob' }] },
};
const body = () => textOf($('.rn-friends-own > div'));
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(routes: Record<string, unknown> = {}, me = 7) {
  if (me) signIn(me);
  page('<div id="asset-resale-data-container"></div>');
  return run('friendsOwn', 'https://www.roblox.com/catalog/9/Hat', { ...ROUTES, ...routes });
}

async function look(routes: Record<string, unknown> = {}) {
  const running = await open(routes);
  await vi.waitFor(() => byName('Check my friends').click());
  return running;
}

describe('friends who own an item', () => {
  it('asks only after a press, and lists who does', async () => {
    const { roblox, errors } = await open();
    await vi.waitFor(() => byName('Check my friends'));
    await settle();
    expect(roblox.calls).toEqual([]);
    byName('Check my friends').click();
    expect($('.rn-friends-own progress').getAttribute('aria-label')).toBe('Loading');
    await vi.waitFor(() => expect($$('.rn-friends-own article')).toHaveLength(1));
    expect(textOf($('.rn-friends-own article'))).toBe('Bob@bob');
    expect(body()).toContain('1 of your 4 friends owns this.');
    expect(errors).toEqual([]);
  });

  it('takes the keyboard to what was asked for, as the button goes away', async () => {
    await open();
    await vi.waitFor(() => byName('Check my friends'));
    byName('Check my friends').focus();
    byName('Check my friends').click();
    expect(document.activeElement).toBe($('.rn-friends-own h3'));
  });

  it('leaves the keyboard where it is when the button did not have it', async () => {
    await look();
    expect(document.activeElement).toBe(document.body);
  });

  it('counts whom it cannot know about', async () => {
    await look({ [owns(4)]: () => status(404) });
    await vi.waitFor(() => expect(body()).toContain('2 friends keep this private.'));
  });

  it('says when nobody does', async () => {
    await look({ [FRIENDS]: { PageItems: [{ id: 1 }] } });
    await vi.waitFor(() => expect(body()).toBe('None of your friends own this, as far as Roblox says.'));
  });

  it('offers to try again when Roblox has a problem', async () => {
    let broken = true;
    const { roblox } = await look({ [owns(4)]: () => (broken ? status(500) : new Response('true')) });
    await vi.waitFor(() => expect($$('.rn-friends-own [role=alert]')).toHaveLength(1));
    const asked = () => roblox.calls.filter((call) => call.url.pathname.endsWith('/is-owned')).length;
    const before = asked();
    broken = false;
    byName('Try again').click();
    await vi.waitFor(() => expect($$('.rn-friends-own article')).toHaveLength(1));
    // Only the one that had failed is asked again.
    expect(asked()).toBe(before + 1);
  });

  it('is not there when signed out', async () => {
    await open({}, 0);
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });
});
