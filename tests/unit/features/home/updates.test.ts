import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Experience } from '../../../../src/api/experiences.ts';
import { moment } from '../../../../src/core/format.ts';
import { Cell } from '../../../../src/core/vault.ts';
import { news } from '../../../../src/features/home/updates.ts';
import type { FakeStorage } from '../../../support/chrome.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';
import { experience, saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const GAME = 'https://www.roblox.com/games/70/Game';
const PLAYED = 'apis /search-landing-page-api/v1';
const GAMES = 'games /v1/games';
const THUMBNAILS = 'thumbnails /v1/batch';
const PAGE = '<div id="HomeContainer"><div class="friend-carousel-container"></div><div id="next"></div></div>';
const META = '<div id="game-detail-meta-data" data-universe-id="7" data-place-id="70" data-root-place-id="70"></div>';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const DAY = 86_400_000;

/** How many days ago each one was updated. */
const UPDATED: Record<number, number> = { 1: 2, 2: 1, 3: 6, 4: 8, 5: 3 };

const recent = (id: number) => ({ universeId: id, rootPlaceId: id * 10, name: `Experience ${id}` });
const history = (...ids: number[]) => ({
  sorts: [
    { sortId: 'Other', games: [recent(99)] },
    { sortId: 'RecentlyVisited', games: ids.map(recent) },
  ],
});
const asked = (call: { url: URL }) => (call.url.searchParams.get('universeIds') ?? '').split(',').map(Number);
const details = (call: { url: URL }) => ({
  data: asked(call).map((id) => experience(id, { updated: new Date(NOW - (UPDATED[id] ?? 1) * DAY).toISOString() })),
});

function routes(extra: Record<string, unknown> = {}) {
  return {
    [PLAYED]: history(1, 2, 3, 4),
    [GAMES]: details,
    [THUMBNAILS]: ({ body }: Call) => ({
      data: (body as { requestId: string; targetId: number }[]).map(({ requestId, targetId }) => ({
        requestId,
        state: 'Completed',
        imageUrl: `https://tr.rbxcdn.com/${targetId}`,
      })),
    }),
    ...extra,
  };
}

const pin = (universeId: number) => ({ universeId, placeId: universeId * 10, name: `Experience ${universeId}` });
const names = () => $$('.rn-updates .rn-tile-name').map(textOf);
const panel = () => document.querySelector('.rn-updates');
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

async function open(over: Record<string, unknown> = routes(), also: ('hiddenExperiences' | 'friendsPlaying' | 'pins')[] = []) {
  signIn();
  page(PAGE);
  return run('freshUpdates', HOME, over, {}, also);
}

/** A route that is answered when the test says so. */
function held() {
  let give: (value: unknown) => void = () => undefined;
  const promise = new Promise((resolve) => (give = resolve));
  return { route: () => promise, give: (value: unknown) => give(value) };
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('news', () => {
  const made = (id: number, days: number) => ({ id, updated: NOW - days * DAY }) as Experience;
  const ids = (list: Experience[]) => list.map((entry) => entry.id);

  it('is what was updated within a week, the latest first', () => {
    expect(ids(news([made(1, 3), made(2, 1), made(3, 6.9), made(4, 7), made(5, 30)], {}, NOW))).toEqual([2, 1, 3]);
    expect(news([], {}, NOW)).toEqual([]);
  });

  it('is only what changed after the last visit', () => {
    const known = [made(1, 3), made(2, 3), made(3, 3)];
    const visits = { 1: NOW - 2 * DAY, 2: NOW - 4 * DAY, 3: NOW - 3 * DAY };
    expect(ids(news(known, visits, NOW))).toEqual([2]);
  });

  it('does not count a visit in the future, from a clock that was wrong', () => {
    expect(ids(news([made(1, 3)], { 1: NOW + DAY }, NOW))).toEqual([1]);
    expect(ids(news([made(1, 3)], { 1: NOW }, NOW))).toEqual([]);
  });

  it('leaves the list that it was given as it was', () => {
    const known = [made(1, 3), made(2, 1)];
    news(known, {}, NOW);
    expect(ids(known)).toEqual([1, 2]);
  });
});

describe('new updates on Home', () => {
  it('shows what you play or pinned and was updated of late, below your friends', async () => {
    // One that is pinned and played at once.
    await saveElsewhere({ pins: [pin(5), pin(1)] });
    const { roblox, errors } = await open(routes(), ['pins']);
    await vi.waitFor(() => expect(names()).toEqual(['Experience 2', 'Experience 1', 'Experience 5', 'Experience 3']));

    expect(textOf($('.rn-updates h2'))).toBe('New updates');
    const column = $('.friend-carousel-container').nextElementSibling as HTMLElement;
    expect(column.classList.contains('rn-home-panels')).toBe(true);
    expect(column.firstElementChild).toBe(panel());

    const first = $<HTMLAnchorElement>('.rn-updates .rn-tile');
    expect([first.getAttribute('href'), first.title]).toEqual(['/games/20/experience', 'Experience 2']);
    expect(textOf($('.rn-tile-numbers', first))).toBe('Updated yesterday');
    expect($('.rn-tile-numbers > span', first).title).toBe(moment(NOW - DAY));
    await vi.waitFor(() => expect($('img', first).getAttribute('src')).toBe('https://tr.rbxcdn.com/2'));

    // Each one once, all in one question.
    expect(roblox.to(GAMES).map((call) => asked(call).sort())).toEqual([[1, 2, 3, 4, 5]]);
    expect(errors).toEqual([]);
  });

  it('leaves out what you have seen since its update', async () => {
    // Seen after the update of 1, and before the update of 2.
    await saveElsewhere({ visits: { 1: NOW - DAY, 2: NOW - 2 * DAY } });
    await open(routes({ [PLAYED]: history(1, 2) }));
    await vi.waitFor(() => expect(names()).toEqual(['Experience 2']));
  });

  it.each([
    [['hiddenExperiences' as const], ['Experience 1']],
    [[], ['Experience 2', 'Experience 1']],
  ])('leaves out what is hidden only while hiding is on (%j)', async (also, expected) => {
    await saveElsewhere({ hidden: [pin(2)], pins: [pin(2)] });
    await open(routes({ [PLAYED]: history(1, 2) }), also);
    await vi.waitFor(() => expect(names()).toEqual(expected));
  });

  it.each([
    ['fails', status(500)],
    ['is refused', status(403)],
    ['has no list of what was played', { sorts: [{ sortId: 'Other', games: [recent(2)] }] }],
  ])('shows the pinned ones when the history %s', async (_, answer) => {
    await saveElsewhere({ pins: [pin(1)] });
    const { errors } = await open(routes({ [PLAYED]: answer }), ['pins']);
    await vi.waitFor(() => expect(names()).toEqual(['Experience 1']));
    expect(errors).toEqual([]);
  });

  it.each([
    ['nothing was played or pinned', { [PLAYED]: history() }],
    ['nothing is new', { [PLAYED]: history(4) }],
    ['Roblox says nothing about them', { [GAMES]: { data: [] } }],
    ['the details fail', { [GAMES]: status(500) }],
  ])('adds nothing when %s', async (_, broken) => {
    const { errors } = await open(routes(broken));
    await pause();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('shows the others when Roblox says nothing about one', async () => {
    await open(routes({ [PLAYED]: history(1, 2), [GAMES]: { data: [experience(2, { updated: new Date(NOW).toISOString() })] } }));
    await vi.waitFor(() => expect(names()).toEqual(['Experience 2']));
  });

  it('asks nothing and adds nothing without an account', async () => {
    await saveElsewhere({ pins: [pin(1)] });
    page(PAGE);
    const { roblox } = await run('freshUpdates', HOME, routes());
    await pause();
    expect(roblox.calls).toHaveLength(0);
    expect($$('.rn')).toHaveLength(0);
  });

  it('waits for Roblox to draw the row of friends', async () => {
    signIn();
    const { roblox } = await run('freshUpdates', HOME, routes());
    await pause();
    expect(roblox.calls).toHaveLength(0);
    page(PAGE);
    await vi.waitFor(() => expect(names()).toHaveLength(3));
  });

  it('shows twelve at first, and goes on where the keyboard was', async () => {
    const many = Array.from({ length: 14 }, (_, index) => index + 10);
    await open(routes({ [PLAYED]: history(...many) }));
    await vi.waitFor(() => expect(names()).toHaveLength(12));
    byName('Show more').click();
    expect(names()).toHaveLength(14);
    expect(document.activeElement).toBe($$('.rn-updates .rn-tile')[12]);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await open(
      routes({ [PLAYED]: history(1), [GAMES]: { data: [experience(1, { name, updated: new Date(NOW).toISOString() })] } }),
    );
    await vi.waitFor(() => expect(names()).toEqual([name]));
    expect($('.rn-updates .rn-tile').title).toBe(name);
    expect($$('.rn-updates .rn-tile-name img')).toHaveLength(0);
  });

  it.each([PLAYED, GAMES])('adds nothing when turned off while %s is answering', async (route) => {
    const late = held();
    const { roblox, vault, errors } = await open(routes({ [route]: late.route }));
    await vi.waitFor(() => expect(roblox.to(route)).toHaveLength(1));
    await vault.settings.update((saved) => ({ ...saved, freshUpdates: { on: false } }));
    late.give(route === PLAYED ? history(1) : { data: [experience(1, { updated: new Date(NOW).toISOString() })] });
    await pause();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('asks about no experience once turned off while the history is on its way', async () => {
    await saveElsewhere({ pins: [pin(1)] });
    const late = held();
    const { roblox, vault } = await open(routes({ [PLAYED]: late.route }));
    await vi.waitFor(() => expect(roblox.to(PLAYED)).toHaveLength(1));
    await vault.settings.update((saved) => ({ ...saved, freshUpdates: { on: false } }));
    await pause();
    expect(roblox.to(GAMES)).toHaveLength(0);
    expect(roblox.to(THUMBNAILS)).toHaveLength(0);
  });

  it('takes the row away when turned off', async () => {
    const { vault } = await open();
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    await vault.settings.update((saved) => ({ ...saved, freshUpdates: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    expect($('#next').previousElementSibling?.className).toBe('friend-carousel-container');
  });
});

describe('the row on Home after something was visited', () => {
  const seen = (...ids: number[]) => saveElsewhere({ visits: Object.fromEntries(ids.map((id) => [id, NOW])) });
  const hidden = () => $('.rn-updates').hidden;
  /** As if it was saved while this page was not listening. */
  const quietly = (visits: Record<number, number>) => {
    (chrome.storage.local as unknown as FakeStorage).values['visits'] = visits;
  };
  const show = (persisted: boolean) => {
    const event = new Event('pageshow');
    Object.defineProperty(event, 'persisted', { value: persisted });
    dispatchEvent(event);
    return pause();
  };

  async function ready() {
    const running = await open(routes({ [PLAYED]: history(1, 2) }));
    await vi.waitFor(() => expect(names()).toEqual(['Experience 2', 'Experience 1']));
    return running;
  }

  it('follows the visits of other tabs, without asking Roblox again', async () => {
    const { roblox } = await ready();
    const asked = roblox.to(GAMES).length;
    await seen(2);
    expect(names()).toEqual(['Experience 1']);
    await seen(1, 2);
    expect([names(), hidden()]).toEqual([[], true]);
    await seen();
    expect([names(), hidden()]).toEqual([['Experience 2', 'Experience 1'], false]);
    expect($$('.rn-updates')).toHaveLength(1);
    expect(roblox.to(GAMES)).toHaveLength(asked);
  });

  it('leaves the row as it is while the same ones are new', async () => {
    await ready();
    const before = $('.rn-updates .rn-tile');
    await seen(3);
    expect($('.rn-updates .rn-tile')).toBe(before);
  });

  it('comes when something is new after all, after there was nothing', async () => {
    await seen(1, 2);
    const { roblox } = await open(routes({ [PLAYED]: history(1, 2) }));
    await vi.waitFor(() => expect(roblox.to(GAMES)).toHaveLength(1));
    await pause();
    expect($$('.rn')).toHaveLength(0);
    await seen(1);
    expect(names()).toEqual(['Experience 2']);
  });

  it('is brought up to date when the browser shows the page again as it was left', async () => {
    await ready();
    quietly({ 2: NOW });
    await show(false);
    expect(names()).toEqual(['Experience 2', 'Experience 1']);
    await show(true);
    await vi.waitFor(() => expect(names()).toEqual(['Experience 1']));
  });

  it('takes out what is hidden while Home is open, and brings it back', async () => {
    const { roblox } = await open(routes({ [PLAYED]: history(1, 2) }), ['hiddenExperiences']);
    await vi.waitFor(() => expect(names()).toEqual(['Experience 2', 'Experience 1']));
    const asked = roblox.to(GAMES).length;
    await saveElsewhere({ hidden: [pin(2)] });
    expect(names()).toEqual(['Experience 1']);
    await saveElsewhere({ hidden: [pin(1), pin(2)] });
    expect([names(), hidden()]).toEqual([[], true]);
    await saveElsewhere({ hidden: [] });
    expect([names(), hidden()]).toEqual([['Experience 2', 'Experience 1'], false]);
    expect(roblox.to(GAMES)).toHaveLength(asked);
  });

  it('has one that was hidden from the start at hand for when it is unhidden', async () => {
    await saveElsewhere({ hidden: [pin(2)] });
    await open(routes({ [PLAYED]: history(1, 2) }), ['hiddenExperiences']);
    await vi.waitFor(() => expect(names()).toEqual(['Experience 1']));
    await saveElsewhere({ hidden: [] });
    expect(names()).toEqual(['Experience 2', 'Experience 1']);
  });

  it.each([0, 20])(
    'takes what is hidden %i ms after it began, while Roblox is still answering, for what is hidden',
    async (ms) => {
      const answer = held();
      const { errors } = await open(routes({ [PLAYED]: answer.route }), ['hiddenExperiences']);
      if (ms) await pause();
      await saveElsewhere({ hidden: [pin(2)] });
      answer.give(history(1, 2));
      await vi.waitFor(() => expect(names()).toEqual(['Experience 1']));
      expect(errors).toEqual([]);
    },
  );

  it('leaves what is hidden alone while hiding is off', async () => {
    await ready();
    await saveElsewhere({ hidden: [pin(2)] });
    expect(names()).toEqual(['Experience 2', 'Experience 1']);
  });

  it('listens no more once turned off', async () => {
    const { vault } = await ready();
    await vault.settings.update((saved) => ({ ...saved, freshUpdates: { on: false } }));
    const read = vi.spyOn(vault.visits, 'get');
    await show(true);
    expect(read).not.toHaveBeenCalled();
  });
});

describe('the visit to an experience', () => {
  it('is noted, with nothing to see and nothing asked', async () => {
    await saveElsewhere({ visits: { 3: 5, 7: 6 } });
    page(META);
    const { roblox, vault, errors } = await run('freshUpdates', GAME, routes());
    await vi.waitFor(async () => expect(await vault.visits.get()).toEqual({ 3: 5, 7: NOW }));
    expect(roblox.calls).toHaveLength(0);
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the experience out of the row on Home', async () => {
    page(META);
    const visit = await run('freshUpdates', GAME, routes());
    await vi.waitFor(async () => expect(await visit.vault.visits.get()).toEqual({ 7: NOW }));
    visit.stop();
    document.body.innerHTML = '';
    await open(routes({ [PLAYED]: history(7, 1) }));
    await vi.waitFor(() => expect(names()).toEqual(['Experience 1']));
  });

  it('is not noted when turned off before Roblox has drawn the page', async () => {
    const { vault } = await run('freshUpdates', GAME, routes());
    await vault.settings.update((saved) => ({ ...saved, freshUpdates: { on: false } }));
    page(META);
    await pause();
    expect(await vault.visits.get()).toEqual({});
  });
});

describe('taking the updates for seen', () => {
  const many = Array.from({ length: 14 }, (_, index) => index + 10);
  const drawn = async (ids: number[]) => {
    const running = await open(routes({ [PLAYED]: history(...ids) }));
    await vi.waitFor(() => expect(names().length).toBeGreaterThan(0));
    return running;
  };

  it('empties the row, also of what is behind "Show more", and Undo brings everything back', async () => {
    await saveElsewhere({ visits: { 10: 5, 99: 6 } });
    const { vault } = await drawn(many);
    byName('Seen').click();
    await vi.waitFor(() => expect($('.rn-updates').hidden).toBe(true));
    const seen = await vault.visits.get();
    expect(Object.keys(seen)).toHaveLength(15);
    expect([seen['23'], seen['99']]).toEqual([NOW, 6]);
    expect(textOf($('.rn-toast > span'))).toBe('Marked as seen');
    byName('Undo').click();
    await vi.waitFor(() => expect(names()).toHaveLength(12));
    expect(await vault.visits.get()).toEqual({ 10: 5, 99: 6 });
  });

  it('is not offered where nothing is written down, as in a private window', async () => {
    vi.spyOn(Cell.prototype, 'frozen', 'get').mockReturnValue(true);
    await drawn([1, 2]);
    expect($$('.rn-updates .rn-panel-actions button')).toEqual([]);
  });

  /** A row as wide as this holds as many tiles of 128 px with 12 px between them. */
  const width = (pixels: number) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(pixels);
  };
  /** The browser says so when the width of what is watched changes, also from and to nothing while it is hidden. */
  function sizes() {
    const watched = new Map<Element, () => void>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        report: () => void;
        constructor(report: () => void) {
          this.report = report;
        }
        observe(target: Element) {
          watched.set(target, this.report);
        }
        disconnect() {
          for (const [target, report] of watched) if (report === this.report) watched.delete(target);
        }
      },
    );
    return {
      watched,
      change: (pixels: number) => {
        width(pixels);
        for (const report of watched.values()) report();
      },
    };
  }

  it('shows one line at first, and the rest behind "Show more"', async () => {
    width(270);
    await drawn([1, 2, 3, 5]);
    expect(names()).toEqual(['Experience 2', 'Experience 1']);
    byName('Show more').click();
    expect(names()).toHaveLength(4);
    expect(document.activeElement).toBe($$('.rn-updates .rn-tile')[2]);
    expect($$('.rn-updates .rn-wide')).toEqual([]);
  });

  it('has no "Show more" when one line holds them all', async () => {
    width(1200);
    await drawn([1, 2]);
    expect($$('.rn-updates .rn-wide')).toEqual([]);
  });

  it('fills the line again when the row gets wider', async () => {
    const { change } = sizes();
    width(130);
    await drawn([1, 2, 3, 5]);
    expect(names()).toHaveLength(1);
    const first = $('.rn-updates .rn-tile');
    change(130);
    expect($('.rn-updates .rn-tile')).toBe(first);
    change(410);
    expect(names()).toHaveLength(3);
  });

  it('is one full line again when it is shown, after it was drawn while its row was hidden', async () => {
    const { watched, change } = sizes();
    width(270);
    const { vault } = await drawn([1, 2, 3, 5]);
    // The heading, whose height no drawing changes.
    expect([...watched.keys()]).toEqual([$('.rn-updates .rn-panel-header')]);
    // Hidden, the row has no width, and another setting draws it again.
    width(0);
    await vault.settings.update((saved) => ({ ...saved, theme: { on: true } }));
    expect(names()).toHaveLength(4);
    change(270);
    expect(names()).toEqual(['Experience 2', 'Experience 1']);
  });

  it('watches the width no more once turned off', async () => {
    const { watched } = sizes();
    const { vault } = await drawn([1, 2]);
    await vault.settings.update((saved) => ({ ...saved, freshUpdates: { on: false } }));
    expect(watched.size).toBe(0);
  });

  it('leaves what is only pinned out while pins are switched off, also while Home is open', async () => {
    await saveElsewhere({ pins: [pin(5), pin(1)] });
    const { vault } = await open(routes({ [PLAYED]: history(1) }), ['pins']);
    await vi.waitFor(() => expect(names()).toEqual(['Experience 1', 'Experience 5']));
    await vault.settings.update((saved) => ({ ...saved, pins: { on: false } }));
    expect(names()).toEqual(['Experience 1']);
    await vault.settings.update((saved) => ({ ...saved, pins: { on: true } }));
    expect(names()).toEqual(['Experience 1', 'Experience 5']);
  });

  it('follows the switch of "Hidden experiences" while Home is open', async () => {
    await saveElsewhere({ hidden: [pin(2)] });
    const { vault } = await open(routes({ [PLAYED]: history(1, 2) }), ['hiddenExperiences']);
    await vi.waitFor(() => expect(names()).toEqual(['Experience 1']));
    await vault.settings.update((saved) => ({ ...saved, hiddenExperiences: { on: false } }));
    expect(names()).toEqual(['Experience 2', 'Experience 1']);
    await vault.settings.update((saved) => ({ ...saved, hiddenExperiences: { on: true } }));
    expect(names()).toEqual(['Experience 1']);
  });
});
