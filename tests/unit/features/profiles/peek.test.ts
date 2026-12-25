import { beforeEach, describe, expect, it, vi } from 'vitest';
import { personAt } from '../../../../src/features/profiles/peek.ts';
import { ASK, PAUSE } from '../../../../src/ui/peek.ts';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { hover } from '../home/fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const INSIGHTS = 'apis /profile-insights-api/v1/multiProfileInsights';
const ROUTES = {
  'users /v1/users/9': { id: 9, name: 'ann', displayName: 'Ann', created: '2020-01-02T12:00:00Z' },
  'friends /v1/users/9/friends/count': { count: 12 },
  'friends /v1/users/9/followers/count': { count: 2_700_000 },
  'friends /v1/users/9/followings/count': { count: 3 },
};
const LINK = '<a id="ann" href="/users/9/profile"><b>Ann</b></a>';
const rest = () => vi.advanceTimersByTimeAsync(PAUSE + 100);
const read = () => $$('.rn-peek .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))].join(': '));

beforeEach(() => {
  vi.useFakeTimers();
});

describe('the person behind a link', () => {
  it('is found from anything inside of it', () => {
    page(LINK);
    expect(personAt($('b'))).toEqual({ link: $('#ann'), id: 9 });
  });

  it.each([
    ['another page of somebody', '<a class="x" href="/users/9/friends">x</a>'],
    ['no number', '<a class="x" href="/users/profile">x</a>'],
    ['nobody', '<a class="x" href="/users/0/profile">x</a>'],
    ['the menu', '<div class="left-nav"><a class="x" href="/users/9/profile">x</a></div>'],
    ['no link', '<p class="x">x</p>'],
  ])('is nobody for %s', (_, html) => {
    page(html);
    expect(personAt($('.x'))).toBeNull();
  });

  it('is one person for the whole tile of a friend on Home', () => {
    page(
      '<div class="friends-carousel-tile"><p class="gap"></p><a id="face" href="/users/9/profile"></a><a id="name" href="/users/9/profile"></a></div>' +
        '<div class="friends-carousel-tile"><p class="add"></p></div>',
    );
    const found = { link: $('#face'), id: 9, tile: $('.friends-carousel-tile') };
    for (const part of ['.gap', '#face', '#name']) expect(personAt($(part))).toEqual(found);
    expect(personAt($('.add'))).toBeNull();
  });

  it('is nobody outside of elements', () => {
    expect(personAt(document)).toBeNull();
  });
});

describe('peeking at people', () => {
  it('shows who it is, and what you share', async () => {
    signIn();
    page(LINK);
    const since = { friendshipAgeInsight: { friendsSinceDateTime: { seconds: Date.parse('2024-05-06T12:00:00Z') / 1000 } } };
    const mutual = { mutualFriendInsight: { mutualFriends: { 5: { username: 'bob', displayName: 'Bob' } } } };
    const { errors } = await run('personPeek', HOME, {
      ...ROUTES,
      [INSIGHTS]: { userInsights: [{ targetUser: 9, profileInsights: [since, mutual] }] },
    });
    hover($('#ann'));
    await rest();
    expect(textOf($('.rn-peek-person'))).toBe('Ann@ann');
    expect(read()).toEqual([
      'Joined: Jan 2, 2020',
      'Friends: 12',
      'Followers: 2.7M',
      'Friends since: May 6, 2024',
      'Mutual friends: 1',
    ]);
    expect(errors).toEqual([]);
  });

  it('leaves out what is not shared, and what Roblox does not say', async () => {
    signIn();
    page(LINK);
    await run('personPeek', HOME, ROUTES);
    hover($('#ann'));
    await rest();
    expect(read()).toHaveLength(3);
  });

  describe('when a friend was last online', () => {
    const HOUR = 3_600_000;
    const line = () => document.querySelector('.rn-peek-presence');
    const openness = () => $('.rn-peek .rn-eye').getAttribute('data-open');
    const since = { friendshipAgeInsight: { friendsSinceDateTime: { seconds: 1_700_000_000 } } };
    const FRIEND = { ...ROUTES, [INSIGHTS]: { userInsights: [{ targetUser: 9, profileInsights: [since] }] } };

    async function look(
      person: { ago: number; game: string | null } | null,
      routes: Record<string, unknown> = ROUTES,
      on = true,
    ) {
      const at = Date.now();
      const people = person ? { '7:9': { at: at - person.ago, game: person.game, placeId: null } } : {};
      await chrome.storage.local.set({ seen: { userId: 7, at, asked: at, people } });
      signIn(7);
      page(LINK);
      await run('personPeek', HOME, routes, {}, on ? ['lastOnline'] : []);
      hover($('#ann'));
      await rest();
    }

    it('says how long ago, at what time, and what they played', async () => {
      await look({ ago: HOUR, game: 'Tower' });
      expect(textOf(line())).toMatch(/^Last online 1 hour agoPlaying Tower\w+, .+ at /);
      expect(openness()).toBe('1');
    });

    it('nearly closes the eye after a day', async () => {
      await look({ ago: 25 * HOUR, game: null });
      expect(line()?.querySelectorAll('small')).toHaveLength(1);
      expect(openness()).toBe('0');
    });

    it('says who is there right now', async () => {
      await look({ ago: 0, game: 'Tower' });
      expect(textOf(line())).toBe('Online nowTower');
      expect(line()?.classList.contains('rn-good')).toBe(true);
      expect(openness()).toBe('2');
    });

    it('says that a friend was not seen yet', async () => {
      await look(null, FRIEND);
      expect(textOf(line())).toBe('Not seen online yet');
    });

    it.each([
      ['of people who are not your friends', null, ROUTES, true],
      ['when that is turned off', { ago: HOUR, game: null }, FRIEND, false],
    ])('says nothing %s', async (_, person, routes, on) => {
      await look(person, routes, on);
      expect($$('.rn-peek')).toHaveLength(1);
      expect(line()).toBeNull();
    });
  });

  describe('while Roblox is still answering', () => {
    const FACE = 'https://tr.rbxcdn.com/30DAY-AvatarHeadshot-AB/150/150/AvatarHeadshot/Webp/noFilter';
    const tile = (src: string) =>
      page(
        `<div class="friends-carousel-tile"><a id="ann" href="/users/9/profile"><img src="${src}"></a><div class="friends-carousel-display-name"> Ann </div></div>`,
      );
    const late = () => {
      const answers: Record<string, (value: unknown) => void> = {};
      const routes = Object.fromEntries(
        Object.keys({ ...ROUTES, [INSIGHTS]: 0 }).map((key) => [key, () => new Promise((resolve) => (answers[key] = resolve))]),
      );
      return { answers, routes };
    };

    it('shows what the page has already, and fills in the rest', async () => {
      const at = Date.now();
      await chrome.storage.local.set({
        seen: { userId: 7, at, asked: at, people: { '7:9': { at: at - 3_600_000, game: null, placeId: null } } },
      });
      signIn(7);
      tile(FACE);
      const { answers, routes } = late();
      const { roblox } = await run('personPeek', HOME, routes, {}, ['lastOnline']);
      hover($('#ann'));
      await vi.advanceTimersByTimeAsync(PAUSE + 5);
      expect(textOf($('.rn-peek-person'))).toBe('Ann');
      expect($('.rn-peek img').getAttribute('src')).toBe(FACE);
      expect(roblox.to('thumbnails /v1/batch')).toHaveLength(0);
      expect(textOf($('.rn-peek-presence'))).toMatch(/^Last online 1 hour ago/);
      expect(read()).toEqual(['Joined: ', 'Friends: ', 'Followers: ', 'Friends since: ']);
      const [head, face] = [$('.rn-peek-person'), $('.rn-peek img')];

      answers['users /v1/users/9']?.(ROUTES['users /v1/users/9']);
      await vi.advanceTimersByTimeAsync(5);
      expect(read()[0]).toBe('Joined: Jan 2, 2020');
      expect(textOf($('.rn-peek-person'))).toBe('Ann@ann');
      answers[INSIGHTS]?.({ userInsights: [] });
      await vi.advanceTimersByTimeAsync(5);
      expect(read()).toHaveLength(3);
      // What was there stays, so nothing blinks.
      expect($('.rn-peek-person')).toBe(head);
      expect($('.rn-peek img')).toBe(face);
    });

    it('asks for the picture when the page has another kind', async () => {
      tile('https://tr.rbxcdn.com/30DAY-Avatar-AB/150/150/Avatar/Webp/noFilter');
      const { roblox } = await run('personPeek', HOME, ROUTES);
      hover($('#ann'));
      await rest();
      expect(roblox.to('thumbnails /v1/batch')).toHaveLength(1);
    });

    it('waits for a name that the page does not have', async () => {
      page(LINK);
      await run('personPeek', HOME, late().routes);
      hover($('#ann'));
      await rest();
      expect($$('.rn-peek-person .rn-wait')).toHaveLength(2);
    });

    it('comes sooner for the next person', async () => {
      page('<a id="ann" href="/users/9/profile">Ann</a><a id="bob" href="/users/8/profile">Bob</a><p id="gap"></p>');
      const never = () => new Promise(() => undefined);
      await run('personPeek', HOME, { 'users /v1/users/*': never, 'friends /v1/users/*/followers/count': never });
      const open = () => $$('.rn-peek:not(.rn-leaving)').length;
      hover($('#ann'));
      await rest();
      expect(open()).toBe(1);
      hover($('#bob'));
      expect(open()).toBe(0);
      await vi.advanceTimersByTimeAsync(ASK + 5);
      expect(open()).toBe(1);
      hover($('#gap'));
      await vi.advanceTimersByTimeAsync(1000);
      hover($('#ann'));
      await vi.advanceTimersByTimeAsync(ASK + 5);
      expect(open()).toBe(0);
    });
  });

  describe('when Roblox does not answer', () => {
    const DOWN = Object.fromEntries(Object.keys(ROUTES).map((key) => [key, status(404)]));

    it('shows what there is', async () => {
      page(LINK);
      await run('personPeek', HOME, { ...ROUTES, 'users /v1/users/9': status(404) });
      hover($('#ann'));
      await rest();
      expect(read()).toEqual(['Joined: –', 'Friends: 12', 'Followers: 2.7M']);
      expect(textOf($('.rn-peek-person'))).toBe('–');
    });

    it('goes away when there is nothing at all', async () => {
      page(LINK);
      const { errors } = await run('personPeek', HOME, DOWN);
      hover($('#ann'));
      await rest();
      expect($$('.rn-peek')).toHaveLength(0);
      expect(errors).toEqual([]);
    });

    it('still knows when a friend was there', async () => {
      const at = Date.now();
      await chrome.storage.local.set({
        seen: { userId: 7, at, asked: at, people: { '7:9': { at: at - 3_600_000, game: null, placeId: null } } },
      });
      signIn(7);
      page(LINK);
      await run('personPeek', HOME, DOWN, {}, ['lastOnline']);
      hover($('#ann'));
      await rest();
      expect(textOf($('.rn-peek-presence'))).toMatch(/^Last online/);
    });

    it('leaves the next window alone when the one before fails late', async () => {
      page('<a id="ann" href="/users/9/profile">Ann</a><a id="bob" href="/users/8/profile">Bob</a>');
      const waiting: ((value: unknown) => void)[] = [];
      await run('personPeek', HOME, {
        ...Object.fromEntries(Object.keys(ROUTES).map((key) => [key, () => new Promise((resolve) => waiting.push(resolve))])),
        'users /v1/users/8': { id: 8, name: 'bob', displayName: 'Bob', created: '2020-01-02T12:00:00Z' },
        'friends /v1/users/8/friends/count': { count: 1 },
        'friends /v1/users/8/followers/count': { count: 1 },
        'friends /v1/users/8/followings/count': { count: 1 },
      });
      hover($('#ann'));
      await rest();
      hover($('#bob'));
      await rest();
      for (const answer of waiting) answer(status(404));
      await vi.advanceTimersByTimeAsync(2000);
      expect($$('.rn-peek:not(.rn-leaving)').map((each) => textOf($('strong', each)))).toEqual(['Bob']);
    });
  });

  it('does not ask what is shared when signed out', async () => {
    page(LINK);
    const { roblox } = await run('personPeek', HOME, ROUTES);
    hover($('#ann'));
    await rest();
    expect(read()).toHaveLength(3);
    expect(roblox.to(INSIGHTS)).toHaveLength(0);
  });
});
