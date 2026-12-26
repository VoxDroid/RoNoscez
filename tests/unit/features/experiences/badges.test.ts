import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Badge } from '../../../../src/api/experiences.ts';
import { moment } from '../../../../src/core/format.ts';
import { arrange, winRate } from '../../../../src/features/experiences/badges.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';
import { FakeIntersections } from '../../../support/setup.ts';

const WHERE = 'https://www.roblox.com/games/20/Game';
const LIST = 'badges /v1/universes/10/badges';
const DATES = 'badges /v1/users/7/badges/awarded-dates';
const NOW = Date.parse('2026-06-15T12:00:00Z');

const HTML = `
  <div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20" data-place-name="Game"></div>
  <div class="game-about-tab-container"><div class="game-description-container"></div><div class="game-badges-list"></div></div>`;

const badge = (id: number, name: string, awarded: number, extra: Record<string, unknown> = {}) => ({
  id,
  displayName: name,
  displayDescription: `About ${name}`,
  enabled: true,
  created: '2024-01-01T12:00:00Z',
  statistics: { pastDayAwardedCount: 3, awardedCount: awarded, winRatePercentage: 0.25 },
  ...extra,
});

const THREE = [
  badge(1, 'Welcome', 500, { created: '2024-01-01T12:00:00Z' }),
  badge(2, 'Legend', 1, { created: '2025-01-01T12:00:00Z' }),
  badge(3, 'Explorer', 20, { created: '2023-01-01T12:00:00Z' }),
];
const WON = { data: [{ badgeId: 3, awardedDate: '2026-06-12T12:00:00Z' }] };

const names = () => $$('.rn-badges article .rn-row-text a').map(textOf);
const detail = () => textOf($('.rn-badges .rn-panel-detail'));

async function open(routes: Record<string, unknown>) {
  page(HTML);
  return run('experienceBadges', WHERE, routes);
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('arrange', () => {
  const list = [
    { id: 1, created: 2, statistics: { awardedCount: 5 } },
    { id: 2, created: 3, statistics: { awardedCount: 1 } },
    { id: 3, created: 1, statistics: { awardedCount: 9 } },
  ] as unknown as Badge[];
  const won = new Map([[3, 100]]);
  const ids = (result: Badge[]) => result.map((entry) => entry.id);

  it.each([
    ['original', [1, 2, 3]],
    ['rarest', [2, 1, 3]],
    ['easiest', [3, 1, 2]],
    ['newest', [2, 1, 3]],
  ] as const)('sorts %s', (sort, expected) => {
    expect(ids(arrange(list, won, sort, 'all'))).toEqual(expected);
    expect(ids(list)).toEqual([1, 2, 3]);
  });

  it('sorts by the share that stands on each, and then by how many have it', () => {
    const rare = [
      [1, 0.2, 1],
      [2, 0.1, 90],
      [3, 0.1, 20],
    ].map(([id, winRatePercentage, awardedCount]) => ({ id, statistics: { winRatePercentage, awardedCount } })) as Badge[];
    expect(ids(arrange(rare, won, 'rarest', 'all'))).toEqual([3, 2, 1]);
    expect(ids(arrange(rare, won, 'easiest', 'all'))).toEqual([1, 2, 3]);
  });

  it('filters by what was won', () => {
    expect(ids(arrange(list, won, 'original', 'won'))).toEqual([3]);
    expect(ids(arrange(list, won, 'original', 'left'))).toEqual([1, 2]);
    expect(arrange([], won, 'rarest', 'all')).toEqual([]);
  });

  it('finds what a friend has and you do not', () => {
    const theirs = new Map([
      [3, 200],
      [1, 200],
    ]);
    expect(ids(arrange(list, won, 'original', 'theirs', theirs))).toEqual([1]);
    expect(ids(arrange(list, won, 'original', 'theirs'))).toEqual([]);
    expect(ids(arrange(list, won, 'original', 'all', theirs))).toEqual([1, 2, 3]);
  });
});

describe('winRate', () => {
  it.each([
    [0, 5, '<0.1%'],
    [0, 0, '0%'],
    [0.000_999, 5, '<0.1%'],
    [0.001, 5, '0.1%'],
    [0.123_45, 5, '12.3%'],
    [1, 5, '100%'],
  ])('writes %f for %d people as %s', (share, count, expected) => {
    expect(winRate(share, count)).toBe(expected);
  });
});

describe('when Roblox gives only so many dates at a time', () => {
  /** Holds the minutes that it waits, until the test lets one pass. */
  const minutes = () => {
    const real = globalThis.setTimeout;
    const waiting: (() => void)[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((work: () => void, ms = 0) =>
      ms > 60_000 ? waiting.push(work) : real(work, Math.min(ms, 5))) as typeof setTimeout);
    return {
      waiting,
      pass: async () => {
        await vi.waitFor(() => expect(waiting).toHaveLength(1));
        waiting.pop()?.();
      },
    };
  };
  const many = Array.from({ length: 901 }, (_, index) => badge(index + 1, `B${index + 1}`, 5));
  const pages = ({ url }: Call) => {
    const start = Number(url.searchParams.get('cursor') ?? 0);
    return { data: many.slice(start, start + 100), nextPageCursor: start + 100 < many.length ? String(start + 100) : null };
  };

  it('shows a very long list at once, and what you won when it is there', async () => {
    signIn();
    const { waiting } = minutes();
    let give: (answer: unknown) => void = () => undefined;
    const held = new Promise((resolve) => (give = resolve));
    const { errors } = await open({ [LIST]: pages, [DATES]: () => held });
    await vi.waitFor(() => expect(detail()).toBe('901 · Loading'));
    expect($$('.rn-badges progress')).toHaveLength(0);
    give(WON);
    await vi.waitFor(() => expect(detail()).toBe('1 of 901 won'));
    expect($$('.rn-badges progress')).toHaveLength(1);
    expect(waiting).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('asks again a minute later while Roblox is busy', async () => {
    signIn();
    const { pass } = minutes();
    let busy = true;
    await open({ [LIST]: { data: THREE }, [DATES]: () => (busy ? status(429) : WON) });
    await vi.waitFor(() => expect(detail()).toBe('3 · Loading'));
    busy = false;
    await pass();
    await vi.waitFor(() => expect(detail()).toBe('1 of 3 won'));
  });

  it('gives up at some point, and does not say any more that they are on their way', async () => {
    signIn();
    const { pass, waiting } = minutes();
    await open({ [LIST]: { data: THREE }, [DATES]: status(429) });
    for (let minute = 0; minute < 3; minute++) await pass();
    await vi.waitFor(() => expect(detail()).toBe('3'));
    expect(waiting).toEqual([]);
  });

  it.each([
    ['a badge', () => $$('.rn-badges article a')[8] as HTMLElement, () => $$('.rn-badges article a')[8]],
    ['the order', () => byName('Sort by'), () => byName('Sort by')],
    ['"Show more"', () => byName('Show more'), () => byName('Show more')],
  ])('keeps the rows that are open, and the keyboard on %s, when the dates come', async (_, pick, same) => {
    signIn();
    minutes();
    let give: (answer: unknown) => void = () => undefined;
    const held = new Promise((resolve) => (give = resolve));
    await open({ [LIST]: pages, [DATES]: () => held });
    await vi.waitFor(() => expect(names()).toHaveLength(6));
    byName('Show more').click();
    byName('Show more').click();
    const before = pick();
    before.focus();
    give(WON);
    await vi.waitFor(() => expect(detail()).toBe('1 of 901 won'));
    expect(names()).toHaveLength(18);
    // It is all drawn anew, and the keyboard is on the same thing again.
    expect(before.isConnected).toBe(false);
    expect(document.activeElement).toBe(same());
  });

  it('takes no keyboard from elsewhere when the dates come', async () => {
    signIn();
    minutes();
    let give: (answer: unknown) => void = () => undefined;
    const held = new Promise((resolve) => (give = resolve));
    await open({ [LIST]: pages, [DATES]: () => held });
    await vi.waitFor(() => expect(names()).toHaveLength(6));
    page('<button type="button" id="elsewhere">Show more</button>');
    $('#elsewhere').focus();
    give(WON);
    await vi.waitFor(() => expect(detail()).toBe('1 of 901 won'));
    expect(document.activeElement).toBe($('#elsewhere'));
  });

  it('leaves the list alone when somebody has gone in the meantime', async () => {
    signIn();
    const { pass, waiting } = minutes();
    const { stop, errors, roblox } = await open({ [LIST]: { data: THREE }, [DATES]: status(429) });
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    const asked = roblox.to(DATES).length;
    stop();
    await pass();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(roblox.to(DATES)).toHaveLength(asked);
    expect(errors).toEqual([]);
  });
});

describe('experience badges', () => {
  it('lists every badge with what you won and when', async () => {
    signIn();
    const { roblox, errors } = await open({ [LIST]: { data: THREE }, [DATES]: WON });
    await vi.waitFor(() => expect(names()).toEqual(['Welcome', 'Legend', 'Explorer']));

    expect(textOf($('.rn-badges h2'))).toBe('Badges');
    expect(detail()).toBe('1 of 3 won');
    expect($('.rn-badges').nextElementSibling?.className).toBe('game-badges-list');
    expect($('.rn-badges').classList.contains('rn-instead')).toBe(true);
    expect($('.rn-badges').hidden).toBe(false);
    const progress = $('.rn-badges progress');
    expect([progress.getAttribute('max'), progress.getAttribute('value')]).toEqual(['3', '1']);

    const [welcome, , explorer] = $$('.rn-badges article') as [HTMLElement, HTMLElement, HTMLElement];
    expect(welcome.classList.contains('rn-dim')).toBe(true);
    expect(explorer.classList.contains('rn-dim')).toBe(false);
    expect($('a', welcome).getAttribute('href')).toBe('/badges/1/badge');
    // A long name is cut off, and the hint has all of it.
    expect($('a', welcome).title).toBe('Welcome');
    expect(textOf($('.rn-row-text p', welcome))).toBe('About Welcome');
    expect(textOf($('strong', welcome))).toBe('25%');
    expect($('strong', welcome).title).toBe('Share of yesterday’s players who won it');
    expect(textOf($('small', welcome))).toBe('500 people have it');
    expect($('small', welcome).title).toBe('3 won yesterday');
    expect(textOf($('strong', explorer))).toBe('Won 3 days ago');
    expect($('strong', explorer).title).toBe(moment(Date.parse('2026-06-12T12:00:00Z')));

    expect(roblox.to(DATES)[0]?.url.searchParams.get('badgeIds')).toBe('1,2,3');
    expect(errors).toEqual([]);
  });

  it('counts one owner as one person and none as people', async () => {
    await open({ [LIST]: { data: [badge(1, 'A', 1), badge(2, 'B', 0), badge(3, 'C', 12_345)] } });
    await vi.waitFor(() =>
      expect($$('.rn-badges small').map(textOf)).toEqual(['1 person has it', '0 people have it', '12,345 people have it']),
    );
  });

  it('says how many won it yesterday where the share is next to nothing', async () => {
    const few = (pastDayAwardedCount: number) => ({
      statistics: { pastDayAwardedCount, awardedCount: 9, winRatePercentage: 0 },
    });
    await open({ [LIST]: { data: [badge(1, 'A', 9, few(1250)), badge(2, 'B', 9, few(0))] } });
    await vi.waitFor(() => expect($$('.rn-badges strong').map(textOf)).toEqual(['1,250 won yesterday', '<0.1%']));
    expect($('.rn-badges strong').title).toBe('Win rate: <0.1%');
  });

  it('asks Roblox for the picture of each badge', async () => {
    const { roblox } = await open({
      [LIST]: { data: [badge(1, 'A', 1)] },
      'thumbnails /v1/batch': {
        data: [{ requestId: 'BadgeIcon:1', state: 'Completed', imageUrl: 'https://tr.rbxcdn.com/a.webp' }],
      },
    });
    await vi.waitFor(() => expect($('.rn-badges img').getAttribute('src')).toBe('https://tr.rbxcdn.com/a.webp'));
    expect(roblox.to('thumbnails /v1/batch')[0]?.body).toMatchObject([{ type: 'BadgeIcon', targetId: 1 }]);
  });

  it('sorts and filters the way you choose', async () => {
    signIn();
    await open({ [LIST]: { data: THREE }, [DATES]: WON });
    await vi.waitFor(() => expect(names()).toHaveLength(3));

    choose('Sort by', 'rarest');
    expect(names()).toEqual(['Legend', 'Explorer', 'Welcome']);
    choose('Sort by', 'easiest');
    expect(names()).toEqual(['Welcome', 'Explorer', 'Legend']);
    choose('Sort by', 'newest');
    expect(names()).toEqual(['Legend', 'Welcome', 'Explorer']);
    choose('Filter', 'left');
    expect(names()).toEqual(['Legend', 'Welcome']);
    choose('Filter', 'won');
    expect(names()).toEqual(['Explorer']);
    choose('Filter', 'all');
    choose('Sort by', 'original');
    expect(names()).toEqual(['Welcome', 'Legend', 'Explorer']);
    expect($$('.rn-badges select')).toHaveLength(2);
  });

  it('says so when nothing fits the filter', async () => {
    signIn();
    await open({ [LIST]: { data: THREE }, [DATES]: { data: [] } });
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    choose('Filter', 'won');
    expect(textOf($('.rn-badges .rn-empty'))).toBe('No badges to show here.');
    expect(detail()).toBe('0 of 3 won');
  });

  it('shows six at first and the rest on demand', async () => {
    const many = Array.from({ length: 8 }, (_, index) => badge(index + 1, `B${index + 1}`, 1));
    await open({ [LIST]: { data: many } });
    await vi.waitFor(() => expect(names()).toHaveLength(6));
    byName('Show more').click();
    expect(names()).toEqual(['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8']);
  });

  it('offers no filter and dims nothing for someone who is signed out', async () => {
    const { roblox } = await open({ [LIST]: { data: THREE } });
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    expect(detail()).toBe('3');
    expect($$('.rn-badges select')).toHaveLength(1);
    expect($$('.rn-badges progress')).toHaveLength(0);
    expect($$('.rn-badges .rn-dim')).toHaveLength(0);
    expect(roblox.to('badges /v1/users/*/badges/awarded-dates')).toHaveLength(0);
  });

  it('still lists the badges when Roblox will not give the dates', async () => {
    signIn();
    const { errors } = await open({ [LIST]: { data: THREE }, [DATES]: status(403) });
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    expect(detail()).toBe('3');
    expect($$('.rn-badges select')).toHaveLength(1);
    expect($$('.rn-badges progress')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  // Without the dates nobody knows which badges were won, so none may look unwon.
  it('dims nothing when the dates are unknown', async () => {
    signIn();
    await open({ [LIST]: { data: THREE }, [DATES]: status(403) });
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    expect($$('.rn-badges .rn-dim')).toHaveLength(0);
  });

  it('leaves out disabled and broken badges', async () => {
    signIn();
    const { roblox } = await open({
      [LIST]: { data: [badge(1, 'Good', 1), badge(2, 'Off', 1, { enabled: false }), { id: 3 }, null] },
      [DATES]: { data: [{ badgeId: 1, awardedDate: 'not a date' }] },
    });
    await vi.waitFor(() => expect(names()).toEqual(['Good']));
    expect(detail()).toBe('0 of 1 won');
    expect(roblox.to(DATES)[0]?.url.searchParams.get('badgeIds')).toBe('1');
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await open({ [LIST]: { data: [badge(1, name, 1, { displayDescription: name })] } });
    await vi.waitFor(() => expect(names()).toEqual([name]));
    expect($$('.rn-badges article img')).toHaveLength(0);
    expect(textOf($('.rn-badges .rn-row-text p'))).toBe(name);
  });

  it('says that there are none without asking for dates', async () => {
    signIn();
    const { roblox } = await open({ [LIST]: { data: [] } });
    await vi.waitFor(() => expect(textOf($('.rn-badges .rn-empty'))).toBe('No badges to show here.'));
    expect(detail()).toBe('0');
    expect($$('.rn-badges progress')).toHaveLength(0);
    expect(roblox.to(DATES)).toHaveLength(0);
    // With nothing to show, the list of Roblox stays, and ours is not there.
    expect($('.rn-badges').hidden).toBe(true);
    expect($('.rn-badges').classList.contains('rn-instead')).toBe(false);
  });

  it('stands in the place of the list of Roblox while it loads, with six rows to come', async () => {
    FakeIntersections.visible = false;
    let answer: (value: unknown) => void = () => undefined;
    await open({ [LIST]: () => new Promise((resolve) => (answer = resolve)) });
    await vi.waitFor(() => expect($$('.rn-badges')).toHaveLength(1));
    const waiting = () => [$('.rn-badges').classList.contains('rn-instead'), $$('.rn-badges [role=status] > *').length];
    // Also before anybody has scrolled there.
    expect(waiting()).toEqual([true, 6]);
    FakeIntersections.show($('.rn-badges'));
    await new Promise((resolve) => setTimeout(resolve));
    expect(waiting()).toEqual([true, 6]);
    answer({ data: THREE });
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    expect(waiting()).toEqual([true, 0]);
  });

  it('offers another try after an error and keeps the list of Roblox until then', async () => {
    let down = true;
    await open({ [LIST]: () => (down ? status(500) : { data: THREE }) });
    await vi.waitFor(() => expect(textOf($('.rn-badges [role=alert] p'))).toBe('Something went wrong. Try again in a moment.'));
    expect($('.rn-badges').classList.contains('rn-instead')).toBe(false);
    down = false;
    byName('Try again').click();
    // While it tries, ours is in the place again.
    expect($('.rn-badges').classList.contains('rn-instead')).toBe(true);
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    expect($$('.rn-badges [role=alert]')).toHaveLength(0);
  });

  it('asks you to sign in when Roblox wants that', async () => {
    await open({ [LIST]: status(401) });
    await vi.waitFor(() => expect(textOf($('.rn-badges [role=alert]'))).toBe('Sign in to Roblox to see this.'));
    expect($$('.rn-badges [role=alert] button')).toHaveLength(0);
  });

  it('asks for nothing until the section is near the screen', async () => {
    FakeIntersections.visible = false;
    const { roblox } = await open({ [LIST]: { data: THREE } });
    await vi.waitFor(() => expect($$('.rn-badges')).toHaveLength(1));
    FakeIntersections.show($('.rn-badges'), false);
    expect(roblox.calls).toHaveLength(0);
    FakeIntersections.show($('.rn-badges'));
    await vi.waitFor(() => expect(names()).toHaveLength(3));
  });

  it('leaves nothing behind when the page is left during a request', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open({
      [LIST]: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await vi.waitFor(() => expect(roblox.to(LIST)).toHaveLength(1));
    stop();
    answer({ data: THREE });
    await new Promise((resolve) => setTimeout(resolve));
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes everything away when turned off', async () => {
    const { vault } = await open({ [LIST]: { data: THREE } });
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    await vault.settings.update((saved) => ({ ...saved, experienceBadges: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    expect($$('.game-badges-list')).toHaveLength(1);
  });
});

it('says that there are more badges than it has read', async () => {
  let page = 0;
  await open({ [LIST]: () => ({ data: [badge(++page, `B${page}`, 5)], nextPageCursor: `next-${page}` }) });
  await vi.waitFor(() => expect(detail()).toMatch(/^\d+\+$/));
});

describe('comparing with a friend', () => {
  const FRIENDS = 'friends /v1/users/7/friends/find';
  const PEOPLE = 'users /v1/users';
  const THEIRS = 'badges /v1/users/*/badges/awarded-dates';
  const dates = (...ids: number[]) => ({ data: ids.map((badgeId) => ({ badgeId, awardedDate: '2026-06-10T12:00:00Z' })) });
  /** You have 3. Amy (2) has 1 and 3, Bob (3) has 2, and Cat (4) has none or keeps them private. */
  const HAVE: Record<string, unknown> = { 7: dates(3), 2: dates(1, 3), 3: dates(2), 4: dates() };
  const who = (url: URL) => url.pathname.split('/')[3] as string;

  const routes = (extra: Record<string, unknown> = {}) => ({
    [LIST]: { data: THREE },
    [FRIENDS]: { PageItems: [{ id: 2 }, { id: 3 }, { id: 4 }], NextCursor: null },
    [PEOPLE]: {
      data: [
        { id: 2, name: 'amy', displayName: 'Amy' },
        { id: 3, name: 'bob', displayName: 'Bob' },
        { id: 4, name: 'cat', displayName: 'Cat' },
      ],
    },
    [THEIRS]: ({ url }: { url: URL }) => HAVE[who(url)],
    ...extra,
  });

  async function ready(extra: Record<string, unknown> = {}) {
    signIn();
    const running = await open(routes(extra));
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    return running;
  }

  async function compare(name: string, button = 'Compare with a friend') {
    byName(button).click();
    await vi.waitFor(() => expect($$('dialog .rn-person')).toHaveLength(3));
    $$<HTMLButtonElement>('dialog .rn-person')
      .find((person) => textOf($('strong', person)) === name)
      ?.click();
  }

  const others = () => $$('.rn-badges article').map((badge) => textOf(badge.querySelector('.rn-other')));
  const filters = () => $$<HTMLOptionElement>('option', byName('Filter')).map((option) => textOf(option));
  const toasted = () => textOf(document.querySelector('.rn-toast > span'));
  const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

  it('shows beside each badge when the friend won it, and how many they have', async () => {
    const { roblox, errors } = await ready();
    await compare('Amy');
    await vi.waitFor(() => expect(detail()).toBe('1 of 3 won · Amy: 2'));
    expect(others()).toEqual(['Amy won it 5 days ago', '', 'Amy won it 5 days ago']);
    expect($('.rn-badges .rn-other').title).toBe(moment(Date.parse('2026-06-10T12:00:00Z')));
    expect(filters()).toEqual(['All', 'Won', 'Still to win', 'Only Amy has it']);
    expect(byName('Stop comparing with Amy')).toBeDefined();
    expect($('.rn-progress').getAttribute('value')).toBe('1');
    const asked = roblox.to(THEIRS).at(-1);
    expect([who(asked?.url as URL), asked?.url.searchParams.get('badgeIds')]).toEqual(['2', '1,2,3']);
    await vi.waitFor(() =>
      expect(roblox.to('thumbnails /v1/batch').flatMap(({ body }) => body as { type: string }[])).toContainEqual(
        expect.objectContaining({ type: 'AvatarHeadShot', targetId: 2 }),
      ),
    );
    expect(errors).toEqual([]);
  });

  it('lists what only the friend has, and keeps the order that was chosen', async () => {
    await ready();
    choose('Sort by', 'rarest');
    await compare('Amy');
    await vi.waitFor(() => expect(others()).toHaveLength(3));
    await vi.waitFor(() => expect(byName('Stop comparing with Amy')).toBeDefined());
    expect(names()).toEqual(['Legend', 'Explorer', 'Welcome']);
    expect(byName<HTMLSelectElement>('Sort by').value).toBe('rarest');
    choose('Filter', 'theirs');
    expect(names()).toEqual(['Welcome']);

    // Another friend takes their place, under the same filter.
    byName('Stop comparing with Amy').click();
    expect(names()).toEqual(['Legend', 'Explorer', 'Welcome']);
    await compare('Bob');
    await vi.waitFor(() => expect(detail()).toBe('1 of 3 won · Bob: 1'));
    choose('Filter', 'theirs');
    expect(names()).toEqual(['Legend']);
  });

  it('has the keyboard on the button that stops it, once a friend was chosen', async () => {
    await ready();
    await compare('Amy');
    await vi.waitFor(() => expect(others()[0]).not.toBe(''));
    expect(document.activeElement).toBe(byName('Stop comparing with Amy'));
  });

  it('stops comparing, with the keyboard back on the button', async () => {
    await ready();
    await compare('Amy');
    await vi.waitFor(() => expect(others()[0]).not.toBe(''));
    choose('Filter', 'theirs');
    byName('Stop comparing with Amy').click();
    expect(detail()).toBe('1 of 3 won');
    expect(others()).toEqual(['', '', '']);
    expect(filters()).toHaveLength(3);
    expect(byName<HTMLSelectElement>('Filter').value).toBe('all');
    expect(names()).toHaveLength(3);
    expect(document.activeElement).toBe(byName('Compare with a friend'));
  });

  it('keeps a filter of your own when the comparing stops', async () => {
    await ready();
    await compare('Amy');
    await vi.waitFor(() => expect(others()[0]).not.toBe(''));
    choose('Filter', 'left');
    byName('Stop comparing with Amy').click();
    expect(byName<HTMLSelectElement>('Filter').value).toBe('left');
    expect(names()).toEqual(['Welcome', 'Legend']);
  });

  const theirs = (code: number) => ({ [THEIRS]: (call: { url: URL }) => (who(call.url) === '7' ? dates(3) : status(code)) });
  const none = (name: string) => `${name} has none of these badges, or keeps them private.`;

  it.each([
    ['has none, or keeps them private', 'Cat', {}, none('Cat'), true],
    ['is refused', 'Amy', theirs(403), none('Amy'), true],
    // Being too busy to say is no answer about the friend.
    ['fails', 'Amy', theirs(500), 'Something went wrong. Try again in a moment.', false],
    ['is that Roblox is busy', 'Amy', theirs(429), 'Something went wrong. Try again in a moment.', false],
  ])('says so and changes nothing when the answer about the friend %s', async (_, name, broken, said, person) => {
    const { errors } = await ready(broken);
    await compare(name);
    await vi.waitFor(() => expect(toasted()).toBe(said));
    // What names somebody is covered in streamer mode.
    expect($('.rn-toast').classList.contains('rn-about-person')).toBe(person);
    expect(detail()).toBe('1 of 3 won');
    expect(others()).toEqual(['', '', '']);
    expect(filters()).toHaveLength(3);
    expect(byName('Compare with a friend')).toBeDefined();
    expect(errors).toEqual([]);
  });

  it('says at once that it is loading', async () => {
    await ready({ [THEIRS]: (call: { url: URL }) => (who(call.url) === '7' ? dates(3) : new Promise(() => undefined)) });
    await compare('Amy');
    expect(toasted()).toBe('Loading');
  });

  it.each([
    ['their badges', dates(1, 3)],
    ['that they have none', dates()],
  ])('is about the friend who was chosen last, also when %s of an earlier one come later', async (_, late) => {
    let answer: (value: unknown) => void = () => undefined;
    const { roblox } = await ready({
      [THEIRS]: (call: { url: URL }) =>
        who(call.url) === '2' ? new Promise((resolve) => (answer = resolve)) : HAVE[who(call.url)],
    });
    await compare('Amy');
    await vi.waitFor(() => expect(roblox.to(THEIRS)).toHaveLength(2));
    await compare('Bob');
    await vi.waitFor(() => expect(detail()).toBe('1 of 3 won · Bob: 1'));
    answer(late);
    await pause();
    expect(detail()).toBe('1 of 3 won · Bob: 1');
    // Nothing is said about the earlier one, and "Loading" is gone with the answer.
    expect(toasted()).toBe('');
  });

  it('stays stopped when a friend who was chosen before answers only afterwards', async () => {
    const answers: Record<string, () => void> = {};
    await ready({
      [THEIRS]: (call: { url: URL }) => {
        const id = who(call.url);
        return id === '7' ? dates(3) : new Promise((resolve) => (answers[id] = () => resolve(HAVE[id])));
      },
    });
    await compare('Amy');
    await vi.waitFor(() => expect(answers['2']).toBeDefined());
    // The list of friends is open again while Amy's answer arrives.
    byName('Compare with a friend').click();
    await vi.waitFor(() => expect($$('dialog .rn-person')).toHaveLength(3));
    const friends = $$<HTMLButtonElement>('dialog .rn-person');
    answers['2']?.();
    await vi.waitFor(() => expect(detail()).toBe('1 of 3 won · Amy: 2'));
    friends.find((person) => textOf($('strong', person)) === 'Bob')?.click();
    await vi.waitFor(() => expect(answers['3']).toBeDefined());
    byName('Stop comparing with Amy').click();
    answers['3']?.();
    await pause();
    expect(detail()).toBe('1 of 3 won');
    expect(byName('Compare with a friend')).toBeDefined();
  });

  it('says nothing and shows nothing when turned off while the answer is on its way', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { roblox, vault, errors } = await ready({
      [THEIRS]: (call: { url: URL }) => (who(call.url) === '7' ? dates(3) : new Promise((resolve) => (answer = resolve))),
    });
    await compare('Amy');
    await vi.waitFor(() => expect(roblox.to(THEIRS)).toHaveLength(2));
    await vault.settings.update((saved) => ({ ...saved, experienceBadges: { on: false } }));
    answer(dates(1));
    await pause();
    expect($$('.rn-badges, dialog')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('closes the list of friends when turned off', async () => {
    const { vault } = await ready();
    byName('Compare with a friend').click();
    await vault.settings.update((saved) => ({ ...saved, experienceBadges: { on: false } }));
    await vi.waitFor(() => expect($$('dialog')).toHaveLength(0));
  });

  it.each([
    ['somebody who is signed out', false, {}],
    ['somebody whose own dates are refused', true, { [THEIRS]: status(403) }],
    ['an experience without badges', true, { [LIST]: { data: [] } }],
  ])('is not offered to %s', async (_, signedIn, extra) => {
    if (signedIn) signIn();
    await open(routes(extra));
    await vi.waitFor(() => expect($$('.rn-badges select').length).toBeGreaterThan(0));
    expect($$('.rn-badges .rn-compare')).toHaveLength(0);
  });
});
