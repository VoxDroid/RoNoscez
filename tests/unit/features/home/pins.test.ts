import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, choose, page, run, textOf } from '../../../support/feature.ts';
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

  it('writes a rating as Roblox does, cut and not rounded', async () => {
    homePage();
    await save(pin(1));
    await run('pins', HOME, routes({ [VOTES]: { data: [{ id: 1, upVotes: 929, downVotes: 71 }] } }));
    await vi.waitFor(() => expect(numbers()[0]?.[0]).toEqual(['Rating', '92%']));
  });

  it('finds the new title when Roblox draws Home again', async () => {
    const inside = '<div class="section"><h1>Home</h1></div><div id="first"></div>';
    page(`<div id="HomeContainer">${inside}</div>`);
    await save(pin(1));
    await run('pins', HOME, routes());
    await drawn();
    $('#HomeContainer').innerHTML = inside;
    await vi.waitFor(() => expect($$('.section + .rn-pins')).toHaveLength(1));
    expect(names()).toEqual(['Pin 1']);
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

describe('folders of pinned experiences', () => {
  const folder = (name: string, ids: number[]) => ({ name, ids, closed: false });
  const chips = () => $$('.rn-pins .rn-chip').map((chip) => [textOf(chip), chip.getAttribute('aria-pressed')]);
  const row = () => $('.rn-pins .rn-chips');
  const chip = (name: string) => $<HTMLButtonElement>(`.rn-pins .rn-chip[data-name="${name}"]`);

  async function open(shelves: unknown[] = [], extra: Record<string, unknown> = {}, where = HOME) {
    homePage();
    await saveElsewhere({ pins: [pin(1), pin(2), pin(3)], shelves, ...extra });
    const running = await run('pins', where, routes());
    await drawn(extra['view'] ? 1 : 3);
    return running;
  }

  it('has no chips before there is a folder with something in it', async () => {
    await open([folder('Empty', []), folder('Gone', [99])]);
    expect(row().hidden).toBe(true);
    expect(byName('Folders', $('.rn-pins'))).toBeDefined();
    expect(names()).toEqual(['Pin 1', 'Pin 2', 'Pin 3']);
  });

  it('shows only what is in the folder that is pressed, and remembers it', async () => {
    const { vault, errors } = await open([folder('Games', [3, 1, 99]), folder('Empty', [])]);
    expect(row().hidden).toBe(false);
    expect([row().getAttribute('role'), row().getAttribute('aria-label')]).toEqual(['group', 'Folders']);
    expect(chips()).toEqual([
      ['All3', 'true'],
      ['Games2', 'false'],
    ]);
    await vault.view.set({ folded: true, communities: 'size', shelf: '' });

    // With the keyboard, the chip has the focus when it is pressed.
    chip('Games').focus();
    chip('Games').click();
    // In the order of the pins, not of the folder.
    expect(names()).toEqual(['Pin 1', 'Pin 3']);
    expect(chips()).toEqual([
      ['All3', 'false'],
      ['Games2', 'true'],
    ]);
    expect(document.activeElement).toBe(chip('Games'));
    await vi.waitFor(async () => expect(await vault.view.get()).toEqual({ folded: true, communities: 'size', shelf: 'Games' }));

    chip('').focus();
    chip('').click();
    expect(names()).toEqual(['Pin 1', 'Pin 2', 'Pin 3']);
    expect(document.activeElement).toBe(chip(''));
    await vi.waitFor(async () => expect((await vault.view.get()).shelf).toBe(''));
    expect(errors).toEqual([]);
  });

  it('opens the folder that was left open', async () => {
    await open([folder('Games', [2])], { view: { shelf: 'Games' } });
    expect(names()).toEqual(['Pin 2']);
    expect(chips()).toEqual([
      ['All3', 'false'],
      ['Games1', 'true'],
    ]);
  });

  it('follows folders and pins that another tab changes, and shows all when the open one is gone', async () => {
    const { vault } = await open([folder('Games', [2, 3])]);
    chip('Games').click();
    await vault.shelves.set([folder('Games', [2, 3]), folder('Work', [1])]);
    expect(chips()).toEqual([
      ['All3', 'false'],
      ['Games2', 'true'],
      ['Work1', 'false'],
    ]);
    expect(names()).toEqual(['Pin 2', 'Pin 3']);
    await vault.pins.set([pin(1), pin(3), pin(4)]);
    expect(names()).toEqual(['Pin 3']);
    await vault.pins.set([pin(1), pin(4)]);
    expect(chips()).toEqual([
      ['All2', 'true'],
      ['Work1', 'false'],
    ]);
    expect(names()).toEqual(['Pin 1', 'Pin 4']);
    await vault.shelves.set([]);
    expect(row().hidden).toBe(true);
    expect(names()).toEqual(['Pin 1', 'Pin 4']);
  });

  it('keeps the folder that was pressed when the storage says only later that it was empty before', async () => {
    const { vault } = await open([folder('Games', [2])]);
    chip('Games').click();
    await vault.shelves.set([folder('Games', [])]);
    expect(row().hidden).toBe(true);
    expect(names()).toEqual(['Pin 1', 'Pin 2', 'Pin 3']);
    await vault.shelves.set([folder('Games', [2])]);
    expect(chips()).toEqual([
      ['All3', 'false'],
      ['Games1', 'true'],
    ]);
    expect(names()).toEqual(['Pin 2']);
  });

  it('follows another tab in the window that makes them', async () => {
    await open([folder('Games', [2])]);
    byName('Folders', $('.rn-pins')).click();
    await saveElsewhere({ shelves: [folder('Later', [1, 2])] });
    expect($$('dialog li.rn-row').map(textOf)).toEqual(['Later2 experiences']);
  });

  it('does not go back to an earlier moment while it saves, and follows other tabs again after that', async () => {
    const { vault } = await open([]);
    // The storage takes its time.
    const waiting: (() => void)[] = [];
    const update = vault.shelves.update.bind(vault.shelves);
    vi.spyOn(vault.shelves, 'update').mockImplementation(async (change) => {
      await new Promise<void>((resolve) => waiting.push(resolve));
      return update(change);
    });
    byName('Folders', $('.rn-pins')).click();
    const window = $('dialog');
    byName<HTMLInputElement>('Name of a new folder', window).value = 'Games';
    byName('Add', window).click();
    const where = byName<HTMLSelectElement>('Folder of Pin 2', window);
    where.value = 'Games';
    where.dispatchEvent(new Event('change', { bubbles: true }));
    chip('Games').focus();
    chip('Games').click();
    expect(names()).toEqual(['Pin 2']);
    for (const go of waiting) {
      go();
      await vi.waitFor(async () => expect(await vault.shelves.get()).not.toEqual([]));
      expect(names()).toEqual(['Pin 2']);
      expect(document.activeElement).toBe(chip('Games'));
    }
    await vi.waitFor(async () => expect(await vault.shelves.get()).toEqual([folder('Games', [2])]));
    await vault.shelves.set([folder('Games', [2, 3])]);
    await vi.waitFor(() => expect(names()).toEqual(['Pin 2', 'Pin 3']));
  });

  it('keeps the keyboard on its chip when another tab changes pins or folders', async () => {
    const { vault } = await open([folder('Games', [2, 3])]);
    chip('Games').focus();
    await vault.pins.set([pin(1), pin(2)]);
    expect(document.activeElement).toBe(chip('Games'));
    chip('').focus();
    await vault.shelves.set([folder('Games', [2]), folder('Work', [1])]);
    expect(document.activeElement).toBe(chip(''));
  });

  it('takes the keyboard nowhere else when its chip is gone, or when it was not on one', async () => {
    const { vault } = await open([folder('Games', [2, 3])]);
    chip('Games').focus();
    await vault.shelves.set([folder('Work', [1])]);
    expect(row().contains(document.activeElement)).toBe(false);
    const button = byName('Folders', $('.rn-pins'));
    button.focus();
    await vault.shelves.set([folder('Games', [1])]);
    expect(document.activeElement).toBe(button);
  });

  it('makes folders, fills them and removes them in a window', async () => {
    const { vault, errors } = await open();
    byName('Folders').click();
    const window = $('dialog');
    expect(textOf($('h2', window))).toBe('Folders');
    expect(textOf($('.rn-note', window))).toBe(
      'Folders stand above your pinned experiences on Home. A press on one shows only what is in it.',
    );
    expect($$('select', window)).toHaveLength(0);
    byName<HTMLInputElement>('Name of a new folder', window).value = ' Games ';
    byName('Add', window).click();
    expect(textOf($('h3', window))).toBe('Pinned');
    expect($$('article strong', window).map(textOf)).toEqual(['Pin 1', 'Pin 2', 'Pin 3']);
    await vi.waitFor(() => expect($$('article img', window)).toHaveLength(3));
    expect(row().hidden).toBe(true);

    choose('Folder of Pin 2', 'Games', window);
    expect(textOf($('ul .rn-row-text p', window))).toBe('1 experience');
    expect(chips()).toEqual([
      ['All3', 'true'],
      ['Games1', 'false'],
    ]);
    choose('Folder of Pin 3', 'Games', window);
    expect(textOf($('ul .rn-row-text p', window))).toBe('2 experiences');
    await vi.waitFor(async () => expect(await vault.shelves.get()).toEqual([folder('Games', [2, 3])]));

    choose('Folder of Pin 2', '', window);
    await vi.waitFor(async () => expect((await vault.shelves.get())[0]?.ids).toEqual([3]));
    byName('Remove the folder Games', window).click();
    expect(row().hidden).toBe(true);
    await vi.waitFor(async () => expect(await vault.shelves.get()).toEqual([]));
    expect(errors).toEqual([]);
  });

  it('also stands on Charts', async () => {
    page('<div class="games-list-container"></div>');
    await saveElsewhere({ pins: [pin(1), pin(2)], shelves: [folder('Games', [2])] });
    await run('pins', CHARTS, routes());
    await drawn(2);
    chip('Games').click();
    expect(names()).toEqual(['Pin 2']);
  });

  it('has neither chips nor a button when folders are turned off', async () => {
    homePage();
    await saveElsewhere({ pins: [pin(1), pin(2)], shelves: [folder('Games', [2])], view: { shelf: 'Games' } });
    const { vault } = await run('pins', HOME, routes(), { folders: false });
    await drawn(2);
    expect(row().hidden).toBe(true);
    expect($$('.rn-pins .rn-panel-actions button')).toHaveLength(0);
    await vault.shelves.set([folder('Work', [1])]);
    expect(row().hidden).toBe(true);
    expect(names()).toEqual(['Pin 1', 'Pin 2']);
  });

  it('keeps a hostile folder name as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await open([folder(name, [1])]);
    expect(chips()[1]).toEqual([`${name}1`, 'false']);
    expect($$('.rn-chips img')).toHaveLength(0);
  });

  it('closes its window and stops following storage when turned off', async () => {
    const { vault, stop } = await open([folder('Games', [2])]);
    byName('Folders').click();
    await vault.settings.update((saved) => ({ ...saved, pins: { on: false } }));
    await vi.waitFor(() => expect($$('dialog')).toHaveLength(0));
    expect($$('.rn')).toHaveLength(0);
    stop();
    expect(listeners()).toBe(0);
  });
});

describe('pins with names that do not do', () => {
  it('gives one that was saved without a name the one from its details, and saves it', async () => {
    homePage();
    await save(pin(1, ''), pin(2));
    const { vault } = await run('pins', HOME, routes());
    await vi.waitFor(() => expect(names()).toEqual(['Experience 1', 'Pin 2']));
    expect((await vault.pins.get()).map((entry) => entry.name)).toEqual(['Experience 1', 'Pin 2']);
  });

  it('leaves it as it is when it cannot be saved', async () => {
    homePage();
    await save(pin(1, ''));
    const { vault, errors } = await run('pins', HOME, routes());
    const update = vi.spyOn(vault.pins, 'update').mockRejectedValue(new Error('full'));
    await vi.waitFor(() => expect(update).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve));
    expect(names()).toEqual(['']);
    expect(errors).toEqual([]);
  });

  it('gives each folder its whole name as a hint, for one that is cut off', async () => {
    homePage();
    const long = 'A folder with a name that does not fit';
    await saveElsewhere({ pins: [pin(1)], shelves: [{ name: long, ids: [1], closed: false }] });
    await run('pins', HOME, routes());
    await drawn();
    expect($$('.rn-pins .rn-chip > span').map((span) => span.title)).toEqual(['All', long]);
  });
});
