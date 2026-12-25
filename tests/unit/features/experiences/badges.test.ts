import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Badge } from '../../../../src/api/experiences.ts';
import { moment } from '../../../../src/core/format.ts';
import { arrange, winRate } from '../../../../src/features/experiences/badges.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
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

  it('filters by what was won', () => {
    expect(ids(arrange(list, won, 'original', 'won'))).toEqual([3]);
    expect(ids(arrange(list, won, 'original', 'left'))).toEqual([1, 2]);
    expect(arrange([], won, 'rarest', 'all')).toEqual([]);
  });
});

describe('winRate', () => {
  it.each([
    [0, '<0.1%'],
    [0.000_999, '<0.1%'],
    [0.001, '0.1%'],
    [0.123_45, '12.3%'],
    [1, '100%'],
  ])('writes %f as %s', (share, expected) => {
    expect(winRate(share)).toBe(expected);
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
    const progress = $('.rn-badges progress');
    expect([progress.getAttribute('max'), progress.getAttribute('value')]).toEqual(['3', '1']);

    const [welcome, , explorer] = $$('.rn-badges article') as [HTMLElement, HTMLElement, HTMLElement];
    expect(welcome.classList.contains('rn-dim')).toBe(true);
    expect(explorer.classList.contains('rn-dim')).toBe(false);
    expect($('a', welcome).getAttribute('href')).toBe('/badges/1/badge');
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
  });

  it('offers another try after an error and keeps the list of Roblox until then', async () => {
    let down = true;
    await open({ [LIST]: () => (down ? status(500) : { data: THREE }) });
    await vi.waitFor(() => expect(textOf($('.rn-badges [role=alert] p'))).toBe('Something went wrong. Try again in a moment.'));
    expect($('.rn-badges').classList.contains('rn-instead')).toBe(false);
    down = false;
    byName('Try again').click();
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
