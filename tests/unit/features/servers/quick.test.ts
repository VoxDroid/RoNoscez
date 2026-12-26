import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/games/20/Game';
const LIST = 'games /v1/games/20/servers/Public';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const HTML = `
  <div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20" data-place-name="Game"></div>
  <div id="game-details-play-button-container"></div>`;

const server = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  playing: 5,
  maxPlayers: 10,
  ping: 60,
  fps: 60,
  ...extra,
});

const SERVERS = { [LIST]: { data: [server('far', { ping: 200 }), server('near', { ping: 20 })] } };

let joined: unknown[];
const toasted = () => textOf(document.querySelector('.rn-toast'));
const items = () => $$('[role=menuitem]').map((item) => textOf(item));
const entry = (label: string) => $$('[role=menuitem]').find((item) => textOf(item).startsWith(label)) as HTMLElement;
const main = () => $<HTMLButtonElement>('.rn-split button');
const chevron = () => byName('More ways to join');
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  joined = [];
  const listener = (event: Event) => {
    event.preventDefault();
    joined.push(JSON.parse((event as CustomEvent<string>).detail));
  };
  document.addEventListener('ronoscez:join', listener);
  onTestFinished(() => document.removeEventListener('ronoscez:join', listener));
});

async function open(routes: Record<string, unknown> = SERVERS, options = {}) {
  page(HTML);
  const running = await run('quickJoin', WHERE, routes, options);
  await vi.waitFor(() => expect($$('.rn-split')).toHaveLength(1));
  return running;
}

async function openMenu() {
  chevron().click();
  await vi.waitFor(() => expect(items()).not.toHaveLength(0));
}

describe('quick join', () => {
  it.each([
    ['ping', 'Best connection', 'Desc'],
    ['fewest', 'Quiet server', 'Asc'],
    ['most', 'Busy server', 'Desc'],
  ])('puts a "%s" button after Play', async (prefer, label, order) => {
    const { roblox } = await open(SERVERS, { prefer });
    expect(textOf(main())).toBe(`Join · ${label}`);
    // All of it, for where it is cut off.
    expect(main().title).toBe(`Join · ${label}`);
    expect($('.rn-split').previousElementSibling?.id).toBe('game-details-play-button-container');
    expect(chevron().getAttribute('aria-haspopup')).toBe('menu');
    main().click();
    await vi.waitFor(() => expect(joined).toHaveLength(1));
    expect(roblox.to(LIST)[0]?.url.searchParams.get('sortOrder')).toBe(order);
  });

  it('joins the best server and remembers it', async () => {
    const { vault } = await open();
    main().click();
    expect(main().disabled).toBe(true);
    await vi.waitFor(() => expect(main().disabled).toBe(false));
    expect(joined).toEqual([{ placeId: 20, serverId: 'near' }]);
    expect(await vault.servers.get()).toEqual([{ placeId: 20, serverId: 'near', name: 'Game', at: NOW }]);
  });

  it('remembers nothing when told not to', async () => {
    const { vault } = await open(SERVERS, { remember: false });
    main().click();
    await vi.waitFor(() => expect(joined).toHaveLength(1));
    expect(await vault.servers.get()).toEqual([]);
  });

  it.each([
    ['there is no server with room', { data: [server('full', { playing: 10 })] }, 'No servers with enough room right now.'],
    ['Roblox fails', status(500), 'Could not find a server. Try again in a moment.'],
  ])('says so when %s', async (_, answer, message) => {
    await open({ [LIST]: answer });
    main().click();
    await vi.waitFor(() => expect(toasted()).toBe(message));
    expect(main().disabled).toBe(false);
    expect(joined).toEqual([]);
  });

  it('offers the other ways to join', async () => {
    const { roblox } = await open();
    await openMenu();
    expect(items()).toEqual([
      'Best connectionThe server with the best ping',
      'Quiet serverThe one with the fewest players',
      'Busy serverThe fullest one with a free place',
    ]);
    expect(chevron().getAttribute('aria-expanded')).toBe('true');
    entry('Quiet server').click();
    expect($$('[role=menu]')).toHaveLength(0);
    await vi.waitFor(() => expect(joined).toEqual([{ placeId: 20, serverId: 'far' }]));
    expect(roblox.to(LIST)[0]?.url.searchParams.get('sortOrder')).toBe('Asc');
  });

  it.each([
    ['Best connection', 'near'],
    ['Busy server', 'far'],
  ])('joins with "%s" from the menu', async (label, serverId) => {
    await open();
    await openMenu();
    entry(label).click();
    await vi.waitFor(() => expect(joined).toEqual([{ placeId: 20, serverId }]));
  });

  it('leads back to the last server of this place', async () => {
    const { vault, roblox } = await open();
    await vault.servers.set([
      { placeId: 99, serverId: 'elsewhere', name: 'Other', at: NOW },
      { placeId: 20, serverId: 'mine', name: 'Game', at: NOW - 86_400_000 },
      { placeId: 20, serverId: 'older', name: 'Game', at: 1 },
    ]);
    await openMenu();
    expect(items().at(-1)).toBe('Last serverJoined yesterday');
    entry('Last server').click();
    await vi.waitFor(async () => expect((await vault.servers.get())[0]?.serverId).toBe('mine'));
    expect(joined).toEqual([{ placeId: 20, serverId: 'mine' }]);
    expect((await vault.servers.get()).map((saved) => saved.at)).toEqual([NOW, NOW, 1]);
    expect(roblox.calls).toHaveLength(0);
  });

  it('offers no last server when nothing is to be remembered, also while one is saved', async () => {
    const { vault } = await open(SERVERS, { remember: false });
    await vault.servers.set([{ placeId: 20, serverId: 'mine', name: 'Game', at: 1 }]);
    await openMenu();
    expect(items()).toHaveLength(3);
    expect(items().join()).not.toContain('Last server');
  });

  // Pressing the arrow of an open menu again must not stack a second menu on it.
  it('never shows two menus', async () => {
    await open();
    await openMenu();
    chevron().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    chevron().click();
    await settle();
    expect($$('[role=menu]').length).toBeLessThanOrEqual(1);
  });

  it('does nothing more when the page is left while it looks', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors, vault } = await open({
      [LIST]: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    const button = main();
    button.click();
    await vi.waitFor(() => expect(roblox.to(LIST)).toHaveLength(1));
    stop();
    answer(SERVERS[LIST]);
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(joined).toEqual([]);
    expect(toasted()).toBe('');
    expect(await vault.servers.get()).toEqual([]);
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the button and its menu away when turned off', async () => {
    const { vault } = await open();
    await openMenu();
    await vault.settings.update((saved) => ({ ...saved, quickJoin: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
  });
});
