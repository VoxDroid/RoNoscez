import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { moment } from '../../../../src/core/format.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { FakeIntersections } from '../../../support/setup.ts';

const WHERE = 'https://www.roblox.com/games/20/Game';
const PLACES = 'develop /v2/universes/10/places';
const NOW = Date.parse('2026-06-15T12:00:00Z');

const META =
  '<div id="game-detail-meta-data" data-universe-id="10" data-place-id="21" data-root-place-id="20" data-place-name="Game"></div>';
const ABOUT = '<div class="game-about-tab-container"></div>';

const place = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  isRootPlace: false,
  created: '2024-01-01T12:00:00Z',
  updated: '2026-06-12T12:00:00Z',
  ...extra,
});

const TWO = [place(20, 'Lobby', { isRootPlace: true }), place(21, 'Arena')];
const names = () => $$('.rn-places article a').map(textOf);
const settle = () => new Promise((resolve) => setTimeout(resolve));

async function open(data: unknown) {
  page(META + ABOUT);
  return run('experiencePlaces', WHERE, { [PLACES]: data });
}

function joins(): unknown[] {
  const seen: unknown[] = [];
  const listener = (event: Event) => {
    event.preventDefault();
    seen.push(JSON.parse((event as CustomEvent<string>).detail));
  };
  document.addEventListener('ronoscez:join', listener);
  onTestFinished(() => document.removeEventListener('ronoscez:join', listener));
  return seen;
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('experience places', () => {
  it('lists the places after the about tab, with marks and join buttons', async () => {
    const seen = joins();
    const { errors } = await open({ data: TWO });
    await vi.waitFor(() => expect(names()).toEqual(['Lobby', 'Arena']));

    expect(textOf($('.rn-places h2'))).toBe('Places');
    expect(textOf($('.rn-places .rn-panel-detail'))).toBe('2');
    expect($('.rn-places').previousElementSibling?.className).toBe('game-about-tab-container');
    const [lobby, arena] = $$('.rn-places article') as [HTMLElement, HTMLElement];
    expect($$('.rn-pill', lobby).map(textOf)).toEqual(['Start place']);
    expect($$('.rn-pill', arena).map(textOf)).toEqual(['You are here']);
    expect($('a', lobby).getAttribute('href')).toBe('/games/20/place');
    // A long name is cut off, and the hint has all of it.
    expect($('a', lobby).title).toBe('Lobby');
    expect(textOf($('p', lobby))).toBe('Updated 3 days ago');
    expect($('p', lobby).title).toBe(moment(Date.parse('2026-06-12T12:00:00Z')));

    byName('Join', arena).click();
    byName('Join', lobby).click();
    expect(seen).toEqual([
      { placeId: 21, serverId: null },
      { placeId: 20, serverId: null },
    ]);
    expect(errors).toEqual([]);
  });

  it('shows six at first', async () => {
    await open({ data: Array.from({ length: 7 }, (_, index) => place(index + 1, `P${index + 1}`)) });
    await vi.waitFor(() => expect(names()).toHaveLength(6));
    byName('Show more').click();
    expect(names()).toHaveLength(7);
    expect(textOf($('.rn-places .rn-panel-detail'))).toBe('7');
  });

  it.each([
    ['no place', []],
    ['one place', [TWO[0]]],
    ['one good place among broken ones', [TWO[0], { id: 'x' }]],
  ])('says nothing about %s', async (_, data) => {
    const { roblox, errors } = await open({ data });
    await vi.waitFor(() => expect(roblox.to(PLACES)).toHaveLength(1));
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('has the start place and the one that you are in first, and the others in the order of Roblox', async () => {
    await open({ data: [place(23, 'Shop'), TWO[1], place(22, 'Cave'), TWO[0]] });
    await vi.waitFor(() => expect(names()).toEqual(['Lobby', 'Arena', 'Shop', 'Cave']));
  });

  it('keeps a hostile name as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await open({ data: [place(20, name), TWO[1]] });
    await vi.waitFor(() => expect(names()).toContain(name));
    expect($$('img')).toHaveLength(0);
  });

  it.each([400, 401, 403, 500])('takes a refusal with %i as nothing to show', async (code) => {
    const { roblox, errors } = await open(status(code));
    await vi.waitFor(() => expect(roblox.to(PLACES).length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('reports what is not a refusal of Roblox', async () => {
    FakeIntersections.visible = false;
    const { api, errors } = await open({ data: TWO });
    await vi.waitFor(() => expect(FakeIntersections.all.size).toBe(1));
    const mistake = new TypeError('broken');
    vi.spyOn(api.experiences, 'places').mockRejectedValue(mistake);
    FakeIntersections.show($('.game-about-tab-container'));
    await vi.waitFor(() => expect(errors).toEqual([mistake]));
    expect($$('.rn')).toHaveLength(0);
  });

  it('waits for the about tab and for it to come near the screen', async () => {
    FakeIntersections.visible = false;
    page(META);
    const { roblox } = await run('experiencePlaces', WHERE, { [PLACES]: { data: TWO } });
    await settle();
    page(ABOUT);
    await vi.waitFor(() => expect(FakeIntersections.all.size).toBe(1));
    expect(roblox.calls).toHaveLength(0);
    FakeIntersections.show($('.game-about-tab-container'));
    await vi.waitFor(() => expect(names()).toHaveLength(2));
  });

  it('comes back when Roblox draws the about tab again', async () => {
    await open({ data: TWO });
    await vi.waitFor(() => expect(names()).toHaveLength(2));
    $('.rn-places').remove();
    $('.game-about-tab-container').remove();
    page(ABOUT);
    await vi.waitFor(() => expect($('.rn-places').previousElementSibling).toBe($('.game-about-tab-container')));
    expect($$('.rn-places')).toHaveLength(1);
  });

  it('adds nothing when the page is left during the request', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    await vi.waitFor(() => expect(roblox.to(PLACES)).toHaveLength(1));
    stop();
    answer({ data: TWO });
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the list away when turned off', async () => {
    const { vault } = await open({ data: TWO });
    await vi.waitFor(() => expect(names()).toHaveLength(2));
    await vault.settings.update((saved) => ({ ...saved, experiencePlaces: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
  });
});

it('says that there are more places than it has read', async () => {
  let id = 30;
  page(META + ABOUT);
  await run('experiencePlaces', WHERE, {
    [PLACES]: () => ({ data: [place(++id, 'Level')], nextPageCursor: `next-${id}` }),
  });
  await vi.waitFor(() => expect(textOf($('.rn-places .rn-panel-detail'))).toMatch(/^\d+\+$/));
});
