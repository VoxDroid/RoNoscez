import { describe, expect, it, vi } from 'vitest';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { experience, saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const CHARTS = 'https://www.roblox.com/charts';
const GAMES = 'games /v1/games';
const VOTES = 'games /v1/games/votes';
const THUMBNAILS = 'thumbnails /v1/batch';

const ids = (call: { url: URL }) => (call.url.searchParams.get('universeIds') ?? '').split(',').map(Number);

function routes(extra: Record<string, unknown> = {}) {
  return {
    [GAMES]: (call: { url: URL }) => ({ data: ids(call).map((id) => experience(id)) }),
    [VOTES]: (call: { url: URL }) => ({ data: ids(call).map((id) => ({ id, upVotes: 9, downVotes: 1 })) }),
    [THUMBNAILS]: (call: { body: unknown }) => ({
      data: (call.body as { requestId: string; targetId: number }[]).map(({ requestId, targetId }) => ({
        requestId,
        state: 'Completed',
        imageUrl: `https://tr.rbxcdn.com/${targetId}`,
      })),
    }),
    ...extra,
  };
}

const pin = (universeId: number, name = `Pin ${universeId}`) => ({ universeId, placeId: universeId * 10, name });
const save = (...list: unknown[]) => saveElsewhere({ pins: list });
const homePage = () => page('<div id="HomeContainer"><div id="first"><h2>Continue</h2></div></div>');
const names = () => $$('.rn-pins .rn-tile-name').map(textOf);
const numbers = () => $$('.rn-pins .rn-tile-numbers').map((tile) => $$(':scope > span', tile).map((s) => [s.title, textOf(s)]));
const drawn = (count = 1) => vi.waitFor(() => expect($$('.rn-pins li')).toHaveLength(count));
const listeners = () => (chrome.storage.local.onChanged as unknown as { size: number }).size;

describe('pinned experiences', () => {
  it('shows the pins at the top of Home, in their saved order', async () => {
    homePage();
    await save(pin(2), pin(1));
    await run('pins', HOME, routes());
    await drawn(2);
    const panel = $('#HomeContainer').firstElementChild as HTMLElement;
    expect(panel.classList.contains('rn-pins')).toBe(true);
    expect(panel.hidden).toBe(false);
    expect(textOf($('h2', panel))).toBe('Pinned');
    expect(names()).toEqual(['Pin 2', 'Pin 1']);
    const tiles = $$<HTMLAnchorElement>('.rn-tile', panel);
    expect(tiles.map((tile) => [tile.getAttribute('href'), tile.title])).toEqual([
      ['/games/20/experience', 'Pin 2'],
      ['/games/10/experience', 'Pin 1'],
    ]);
  });

  it('stays below the title of the page', async () => {
    page('<div id="HomeContainer"><div class="section"><h1>Home</h1></div><div id="first"></div></div>');
    await save(pin(1));
    await run('pins', HOME, routes());
    await drawn();
    expect($('.section').nextElementSibling?.classList.contains('rn-pins')).toBe(true);
  });

  it('says when something was updated in the last three days', async () => {
    homePage();
    await save(pin(1), pin(2));
    const updated = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    await run(
      'pins',
      HOME,
      routes({ [GAMES]: { data: [experience(1, { updated: updated(2) }), experience(2, { updated: updated(4) })] } }),
    );
    await vi.waitFor(() => expect($$('.rn-news').map(textOf)).toEqual(['Updated 2 days ago']));
    expect($('.rn-news').closest('a')?.title).toBe('Pin 1');
  });

  it('adds pictures, ratings and players, asking once for all of them', async () => {
    homePage();
    await save(pin(1), pin(2));
    const { roblox } = await run('pins', HOME, routes());
    await vi.waitFor(() => expect($$('.rn-pins img')).toHaveLength(2));
    await vi.waitFor(() => expect(numbers()[1]).toHaveLength(2));
    expect($$<HTMLImageElement>('.rn-pins img').map((img) => img.getAttribute('src'))).toEqual([
      'https://tr.rbxcdn.com/1',
      'https://tr.rbxcdn.com/2',
    ]);
    expect(numbers()[0]).toEqual([
      ['Rating', '90%'],
      ['Playing', '1.2K'],
    ]);
    expect(roblox.to(GAMES).map((call) => call.url.searchParams.get('universeIds'))).toEqual(['1,2']);
    expect(roblox.to(VOTES)).toHaveLength(1);
    expect(roblox.to(THUMBNAILS)).toHaveLength(1);
  });

  it('stands above the chart lists on Charts', async () => {
    page('<div id="above"></div><div class="games-list-container"></div>');
    await save(pin(1));
    await run('pins', CHARTS, routes());
    await drawn();
    expect($('.games-list-container').previousElementSibling).toBe($('.rn-pins'));
  });

  it('waits for Roblox to draw the place it belongs in', async () => {
    await save(pin(1));
    await run('pins', HOME, routes());
    await new Promise((resolve) => setTimeout(resolve));
    expect($$('.rn-pins')).toHaveLength(0);
    homePage();
    await drawn();
    expect($('#HomeContainer').firstElementChild).toBe($('.rn-pins'));
  });

  it('comes back when Roblox draws Home again', async () => {
    homePage();
    await save(pin(1));
    await run('pins', HOME, routes());
    await drawn();
    $('#HomeContainer').remove();
    homePage();
    await vi.waitFor(() => expect($('#HomeContainer').firstElementChild?.classList.contains('rn-pins')).toBe(true));
    expect($$('.rn-pins')).toHaveLength(1);
  });

  it('stays out of sight without pins and follows what other tabs change', async () => {
    homePage();
    await run('pins', HOME, routes());
    await vi.waitFor(() => expect($$('.rn-pins')).toHaveLength(1));
    expect($('.rn-pins').hidden).toBe(true);
    await save(pin(1), pin(2));
    expect($('.rn-pins').hidden).toBe(false);
    expect(names()).toEqual(['Pin 1', 'Pin 2']);
    await save(pin(2));
    expect(names()).toEqual(['Pin 2']);
    await save();
    expect($('.rn-pins').hidden).toBe(true);
    expect(names()).toEqual([]);
  });

  it.each([
    ['Roblox fails', { [GAMES]: status(500) }],
    ['the votes fail', { [VOTES]: status(429) }],
  ])('keeps the tile as a plain link when %s', async (_, broken) => {
    homePage();
    await save(pin(1));
    const { errors } = await run('pins', HOME, routes(broken));
    await vi.waitFor(() => expect($$('.rn-pins img')).toHaveLength(1));
    expect($('.rn-pins .rn-tile').getAttribute('href')).toBe('/games/10/experience');
    expect(numbers()).toEqual([[]]);
    expect(errors).toEqual([]);
  });

  it.each([
    ['details', { [GAMES]: { data: [] } }, [['Rating', '90%']]],
    ['votes', { [VOTES]: { data: [] } }, [['Playing', '1.2K']]],
  ])('shows what there is when there are no %s', async (_, missing, expected) => {
    homePage();
    await save(pin(1));
    await run('pins', HOME, routes(missing));
    await vi.waitFor(() => expect(numbers()[0]).toEqual(expected));
  });

  it('shows no picture while Roblox has none ready, and marks one that failed', async () => {
    homePage();
    await save(pin(1));
    const pending = {
      [THUMBNAILS]: { data: [{ requestId: 'GameIcon:1', state: 'Pending', imageUrl: '' }] },
    };
    await run('pins', HOME, routes(pending));
    await vi.waitFor(() => expect(numbers()[0]).toHaveLength(2));
    expect($$('.rn-pins img')).toHaveLength(0);
    expect($('.rn-pins .rn-picture').classList.contains('rn-picture-missing')).toBe(false);
  });

  it('marks a picture that could not be loaded', async () => {
    homePage();
    await save(pin(1));
    await run('pins', HOME, routes({ [THUMBNAILS]: status(500) }));
    await vi.waitFor(() => expect($('.rn-pins .rn-picture').classList.contains('rn-picture-missing')).toBe(true));
  });

  it('keeps the good entries of a damaged list', async () => {
    homePage();
    await save({ name: 'no ids' }, pin(1), 'nonsense');
    await run('pins', HOME, routes());
    await drawn();
    expect(names()).toEqual(['Pin 1']);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    homePage();
    await save(pin(1, name));
    await run('pins', HOME, routes({ [THUMBNAILS]: { data: [] } }));
    await drawn();
    expect(names()).toEqual([name]);
    expect($<HTMLAnchorElement>('.rn-pins .rn-tile').title).toBe(name);
    expect($$('.rn-pins img')).toHaveLength(0);
  });

  it('takes the row away when turned off', async () => {
    homePage();
    await save(pin(1));
    const { stop, roblox } = await run('pins', HOME, routes());
    await drawn();
    await saveElsewhere({ settings: { pins: { on: false } } });
    expect($$('.rn-pins')).toHaveLength(0);
    stop();
    expect(listeners()).toBe(0);
    const before = roblox.calls.length;
    await save(pin(5));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(roblox.calls).toHaveLength(before);
  });

  // pins.ts: the storage listener is added after an await, when the signal may already have
  // ended; Cell.onChange (core/vault.ts) then keeps it, so a feature that is off still asks Roblox.
  it('asks Roblox nothing after it ended while it was still starting', async () => {
    homePage();
    const { stop, roblox } = await run('pins', HOME, routes());
    stop();
    await new Promise((resolve) => setTimeout(resolve));
    await save(pin(1));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(roblox.calls).toHaveLength(0);
  });
});
