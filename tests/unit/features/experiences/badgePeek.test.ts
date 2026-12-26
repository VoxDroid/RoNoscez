import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAUSE } from '../../../../src/ui/peek.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { experience, hover, joins } from '../home/fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const ICONS = 'thumbnails /v1/batch';
const BADGE = 'badges /v1/badges/5';
const GAMES = 'games /v1/games';
const DATES = 'badges /v1/users/7/badges/awarded-dates';

const badge = (extra: object = {}) => ({
  id: 5,
  displayName: 'Climber',
  displayDescription: 'Reach the top.',
  enabled: true,
  created: '2020-01-05T12:00:00Z',
  statistics: { pastDayAwardedCount: 3, awardedCount: 45_600, winRatePercentage: 0.25 },
  awardingUniverse: { id: 200, name: 'Tower', rootPlaceId: 20 },
  ...extra,
});
const ROUTES = { [BADGE]: badge(), [GAMES]: { data: [experience(200)] } };
const TILE =
  '<div id="content"><div class="base-tile"><a class="flex flex-col" href="/badges/5/Name" title="Name"><b>Name</b></a></div></div>';

const rest = () => vi.advanceTimersByTimeAsync(PAUSE + 50);
const read = () => $$('.rn-peek .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))].join(': '));
const playing = () => textOf($('.rn-peek-from p'));
const waiting = () => $$('.rn-peek .rn-wait');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-10T12:00:00Z'));
  page(TILE);
});

/** Turns the feature on and puts the pointer on the badge. */
async function look(routes: Record<string, unknown> = {}) {
  const running = await run('badgePeek', HOME, { ...ROUTES, ...routes });
  hover($('#content b'));
  await rest();
  return running;
}

/** An answer that comes when the test says so. */
function late() {
  let answer: (value: unknown) => void = () => undefined;
  const route = () => new Promise((resolve) => (answer = resolve));
  return { route, answer: (value: unknown) => answer(value) };
}

describe('the card about a badge', () => {
  it('says what it is for, how rare it is, and which experience it is from', async () => {
    const { errors, roblox } = await look();
    expect(textOf($('.rn-peek > strong'))).toBe('Climber');
    expect(textOf($('.rn-peek-about'))).toBe('Reach the top.');
    expect(textOf($('.rn-peek-from strong'))).toBe('Tower');
    expect(playing()).toBe('1,234 playing');
    expect(read()).toEqual(['Win rate: 25%', 'Times won: 45.6K', 'Created: 6 years ago']);
    expect(roblox.to(DATES)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('is there at once with the name on the tile, but not for a link without one', async () => {
    const answer = late();
    await look({ [BADGE]: answer.route });
    expect(textOf($('.rn-peek > strong'))).toBe('Name');
    expect(read()).toEqual(['Win rate: ', 'Times won: ', 'Created: ']);
    expect(waiting()).toHaveLength(3);
    answer.answer(badge());
    await vi.advanceTimersByTimeAsync(50);
    expect(textOf($('.rn-peek > strong'))).toBe('Climber');
    expect($$('.rn-peek')).toHaveLength(1);
  });

  it('waits for the name when the link does not have it', async () => {
    $('#content a').removeAttribute('title');
    const answer = late();
    await look({ [BADGE]: answer.route });
    expect($$('.rn-peek')).toHaveLength(0);
    answer.answer(badge());
    await vi.advanceTimersByTimeAsync(50);
    expect(textOf($('.rn-peek > strong'))).toBe('Climber');
  });

  it('stays away from the list of badges of RoNoscez, which says it all already', async () => {
    page('<div class="rn rn-badges"><a href="/badges/5/Name" title="Name">Name</a></div>');
    const { roblox } = await run('badgePeek', HOME, ROUTES);
    hover($('.rn-badges a'));
    await rest();
    expect($$('.rn-peek')).toHaveLength(0);
    expect(roblox.calls).toHaveLength(0);
  });

  it('leads into that experience', async () => {
    const joined = joins();
    await look();
    byName('Play').click();
    expect(joined).toEqual([{ placeId: 20, serverId: null }]);
    expect(byName<HTMLAnchorElement>('Open experience').getAttribute('href')).toBe('/games/20/experience');
  });

  it('says when you won it', async () => {
    signIn();
    await look({ [DATES]: { data: [{ badgeId: 5, awardedDate: '2024-05-06T12:00:00Z' }] } });
    expect(read()[2]).toBe('You won it: May 6, 2024');
  });

  it.each([
    ['you did not win it', { data: [] }],
    ['Roblox does not say whether you did', status(500)],
  ])('keeps the day that it was made when %s', async (_, dates) => {
    signIn();
    const { errors } = await look({ [DATES]: dates });
    expect(read()[2]).toBe('Created: 6 years ago');
    expect(playing()).toBe('1,234 playing');
    expect(errors).toEqual([]);
  });

  it('leaves out what a badge does not have', async () => {
    const { roblox } = await look({ [BADGE]: badge({ displayDescription: '', awardingUniverse: null }) });
    expect(textOf($('.rn-peek > strong'))).toBe('Climber');
    expect($$('.rn-peek-about, .rn-peek-from, .rn-peek-actions')).toHaveLength(0);
    expect(roblox.to(GAMES)).toHaveLength(0);
  });

  it('fills in who plays when that comes after it showed, without losing the picture or the keyboard', async () => {
    const games = late();
    await look({ [GAMES]: games.route, [ICONS]: { data: [] } });
    expect(waiting()).toHaveLength(1);
    const icon = $('.rn-peek-from .rn-picture');
    byName('Play').focus();
    games.answer({ data: [experience(200)] });
    await vi.advanceTimersByTimeAsync(50);
    expect(playing()).toBe('1,234 playing');
    expect(waiting()).toHaveLength(0);
    expect($('.rn-peek-from .rn-picture')).toBe(icon);
    expect(document.activeElement).toBe(byName('Play'));
  });

  it.each([
    ['fails', status(500), '–'],
    ['does not know the experience', { data: [] }, '–'],
  ])('stops waiting for who plays when Roblox %s', async (_, answer, shown) => {
    const { errors } = await look({ [GAMES]: answer });
    await vi.advanceTimersByTimeAsync(2000);
    expect(playing()).toBe(shown);
    expect(waiting()).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('shows nothing when the badge cannot be read', async () => {
    const { errors } = await look({ [BADGE]: status(404) });
    expect($$('.rn-peek')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await look({
      [BADGE]: badge({
        displayName: name,
        displayDescription: name,
        awardingUniverse: { id: 200, name, rootPlaceId: 20 },
      }),
      [ICONS]: { data: [] },
    });
    expect([textOf($('.rn-peek > strong')), textOf($('.rn-peek-about')), textOf($('.rn-peek-from strong'))]).toEqual([
      name,
      name,
      name,
    ]);
    expect($$('.rn-peek img')).toHaveLength(0);
  });

  it('is found on a page in another language too', async () => {
    $('#content a').setAttribute('href', '/de/badges/5/Name');
    await look();
    expect(textOf($('.rn-peek > strong'))).toBe('Climber');
  });

  it('goes when the feature is turned off, and nothing comes later', async () => {
    const games = late();
    const { stop, errors } = await look({ [GAMES]: games.route });
    stop();
    games.answer({ data: [experience(200)] });
    await rest();
    expect($$('.rn-peek')).toHaveLength(0);
    expect(errors).toEqual([]);
  });
});
