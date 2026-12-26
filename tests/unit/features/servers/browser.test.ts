import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { moment } from '../../../../src/core/format.ts';
import { pingLevel } from '../../../../src/features/servers/browser.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { FakeIntersections } from '../../../support/setup.ts';

const WHERE = 'https://www.roblox.com/games/20/Game';
const LIST = 'games /v1/games/20/servers/Public';
const NEAR = 'games /v2/games/20/servers/Public';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const META =
  '<div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20" data-place-name="Game"></div>';
const TAB = '<div id="game-instances" class="tab-pane"><p>Roblox</p></div>';

const server = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  playing: 5,
  maxPlayers: 10,
  ping: 60,
  fps: 60,
  friendCount: 0,
  ...extra,
});

/** Servers whose id can be read off the page: "playing" tells them apart. */
const many = (from: number, count: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: count }, (_, index) =>
    server(`s${from + index}`, { playing: from + index, maxPlayers: 1000, ping: from + index, ...extra }),
  );

type Call = { url: URL };

/** A list with pages: each entry is one page, or an answer of its own. */
const pages =
  (...list: unknown[]) =>
  ({ url }: Call) => {
    const index = Number(url.searchParams.get('cursor') ?? 0);
    const found = list[index];
    if (!Array.isArray(found)) return typeof found === 'function' ? found() : found;
    return { data: found, nextPageCursor: index + 1 < list.length ? String(index + 1) : null };
  };

let joined: unknown[];
const rows = () => $$('.rn-servers .rn-two > li');
const counts = () => rows().map((row) => textOf($('strong', row)).split(' ')[0]);
const empty = () => textOf(document.querySelector('.rn-servers .rn-empty:not([role=alert])'));
const alertText = () => textOf(document.querySelector('.rn-servers [role=alert] p'));
const detail = () => textOf($('.rn-servers .rn-panel-detail'));
const more = () => $$('.rn-servers button').find((button) => textOf(button) === 'Show more') as HTMLButtonElement;
const recent = () => $$('.rn-recent li');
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

async function open(routes: Record<string, unknown>, options = {}) {
  page(META + TAB);
  return run('serverBrowser', WHERE, routes, options);
}

async function ready(routes: Record<string, unknown>, options = {}) {
  const running = await open(routes, options);
  await vi.waitFor(() => expect($$('.rn-servers [aria-busy], .rn-servers .rn-skeleton')).toHaveLength(0));
  await vi.waitFor(() => expect($$('.rn-servers .rn-two, .rn-servers .rn-empty')).not.toHaveLength(0));
  return running;
}

describe('pingLevel', () => {
  it.each([
    [0, 'good'],
    [89, 'good'],
    [90, 'fair'],
    [179, 'fair'],
    [180, 'poor'],
    [9999, 'poor'],
  ])('calls %i ms %s', (ping, level) => {
    expect(pingLevel(ping)).toBe(level);
  });
});

describe('server browser', () => {
  it('shows a few of the players, friends first and with their name', async () => {
    const asked: Record<string, unknown>[] = [];
    await ready({
      [LIST]: pages([
        server('one', {
          playerTokens: ['STRANGER', 'FRIEND', 7],
          players: [{ id: 42, displayName: 'Kim', playerToken: 'FRIEND' }, { id: 'odd' }],
        }),
        server('two', { playerTokens: null, players: null }),
      ]),
      'thumbnails /v1/batch': ({ body }: { body: Record<string, unknown>[] }) => {
        asked.push(...body);
        return {
          data: body.map(({ requestId, token }) => ({
            requestId,
            state: 'Completed',
            imageUrl: `https://tr.rbxcdn.com/${token ?? 'kim'}`,
          })),
        };
      },
    });
    await vi.waitFor(() => expect($$('.rn-inside img')).toHaveLength(2));
    const [friend, stranger] = [...$('.rn-inside').children] as HTMLElement[];
    expect([friend?.getAttribute('href'), friend?.title, friend?.getAttribute('aria-label')]).toEqual([
      '/users/42/profile',
      'Kim',
      'Kim',
    ]);
    expect(friend?.querySelector('img')?.src).toBe('https://tr.rbxcdn.com/kim');
    expect([stranger?.tagName, stranger?.title]).toEqual(['SPAN', 'Roblox does not say who this is']);
    expect(stranger?.querySelector('img')?.src).toBe('https://tr.rbxcdn.com/STRANGER');
    expect(asked.map(({ type, targetId, token }) => [type, targetId, token])).toEqual([
      ['AvatarHeadShot', 42, undefined],
      ['AvatarHeadShot', 0, 'STRANGER'],
    ]);
    expect(rows()[1]?.querySelector('.rn-inside')).toBeNull();
  });

  it('has room for six of them, and counts the other friends', async () => {
    const friends = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: index + 1,
        displayName: `F${index + 1}`,
        playerToken: `T${index + 1}`,
      }));
    await ready({
      [LIST]: pages([
        server('one', { playerTokens: ['A', 'B', 'C'], players: friends(4) }),
        server('two', { playerTokens: ['A'], players: friends(8) }),
      ]),
    });
    const inside = (index: number) => [...(rows()[index]?.querySelector('.rn-inside')?.children ?? [])] as HTMLElement[];
    expect(inside(0).map((face) => face.tagName)).toEqual(['A', 'A', 'A', 'A', 'SPAN', 'SPAN']);
    expect(inside(1).map((face) => face.tagName)).toEqual(['A', 'A', 'A', 'A', 'A', 'A', 'SMALL']);
    expect([textOf(inside(1)[6]), inside(1)[6]?.title]).toEqual(['+2', 'F7\nF8']);
  });

  it('lists servers with the best connection first and says what is wrong with them', async () => {
    const { errors, roblox } = await ready({
      [LIST]: {
        data: [
          server('slow', { playing: 1, ping: 10, fps: 12.6 }),
          server('far', { playing: 2, ping: 250, friendCount: 2 }),
          server('unknown', { playing: 3, ping: null, fps: null }),
          server('mid', { playing: 4, ping: 100, friendCount: 1, fps: 30 }),
          server('near', { playing: 6, ping: 45 }),
        ],
      },
    });
    expect(textOf($('.rn-servers h2'))).toBe('Servers');
    expect($('#game-instances').lastElementChild?.classList.contains('rn-servers')).toBe(true);
    expect($$('.rn-servers.rn-instead')).toHaveLength(1);
    expect(detail()).toBe('Lowest average ping first');
    expect(counts()).toEqual(['6', '4', '2', '3', '1']);
    expect(rows().map((row) => $$('.rn-pill', row).map(textOf))).toEqual([
      ['45 ms'],
      ['1 friend', '100 ms'],
      ['2 friends', '250 ms'],
      [],
      ['Slow', '10 ms'],
    ]);
    const [near, mid, far, , slow] = rows() as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(textOf($('strong', near))).toBe('6 of 10 players');
    expect([$('meter', near).getAttribute('max'), $('meter', near).getAttribute('value')]).toEqual(['10', '6']);
    expect($('.rn-ping-good', near).title).toBe('Average ping of the players in this server');
    expect($('.rn-ping-fair', mid)).toBeDefined();
    expect($('.rn-ping-poor', far)).toBeDefined();
    expect($('[title^="This server"]', slow).title).toBe('This server runs at 13 frames per second. 60 is normal.');
    expect(more().hidden).toBe(true);
    expect(recent()).toHaveLength(0);
    expect(roblox.to(NEAR)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the place of the public list, also in the newer layout, and leaves the others', async () => {
    const section = (title: string) => `<div class="flex flex-col gap-large width-full"><h3> ${title} </h3></div>`;
    page(
      `${META}<div id="game-instances">${section('Private Servers')}${section('Other Servers')}<div class="flex flex-col gap-large"></div></div>`,
    );
    await run('serverBrowser', WHERE, { [LIST]: { data: [server('a')] } });
    await vi.waitFor(() => expect($$('.rn-other-servers')).toHaveLength(1));
    expect(textOf($('.rn-other-servers'))).toBe('Other Servers');
  });

  it('gives the place back when it has nothing to show', async () => {
    let broken = true;
    await open({ [LIST]: () => (broken ? status(500) : { data: [server('a')] }) });
    await vi.waitFor(() => expect($$('.rn-servers [role=alert]')).toHaveLength(1));
    expect($$('.rn-instead')).toHaveLength(0);
    broken = false;
    byName('Try again').click();
    await vi.waitFor(() => expect($$('.rn-instead')).toHaveLength(1));
  });

  it('keeps the order in which Roblox gives the nearest servers', async () => {
    signIn();
    const { roblox } = await ready({
      [NEAR]: { data: [server('b', { playing: 2, ping: 90 }), server('a', { playing: 1, ping: 10 })] },
      [LIST]: { data: [server('c', { playing: 3, ping: 5 }), server('a', { playing: 1, ping: 10 })] },
    });
    // The others follow, because the nearest are only a handful.
    expect(counts()).toEqual(['2', '1', '3']);
    expect(detail()).toBe('Closest to you first');
    expect(roblox.to(LIST)).toHaveLength(1);
  });

  it('starts with the sorting you chose in the settings', async () => {
    const { roblox } = await ready({ [LIST]: { data: many(1, 2) } }, { sort: 'fewest' });
    expect(byName<HTMLSelectElement>('Sort by').value).toBe('fewest');
    expect(roblox.to(LIST)[0]?.url.searchParams.get('sortOrder')).toBe('Asc');
    expect(detail()).toBe('');
  });

  it('asks again when you choose another sorting', async () => {
    const { roblox } = await ready({
      [LIST]: ({ url }: Call) => ({ data: url.searchParams.get('sortOrder') === 'Asc' ? many(1, 1) : many(9, 1) }),
    });
    expect(counts()).toEqual(['9']);
    choose('Sort by', 'fewest');
    await vi.waitFor(() => expect(counts()).toEqual(['1']));
    expect(detail()).toBe('');
    choose('Sort by', 'most');
    await vi.waitFor(() => expect(counts()).toEqual(['9']));
    expect(roblox.calls.map((call) => call.url.searchParams.get('sortOrder'))).toEqual(['Desc', 'Asc']);
  });

  it('says nothing about the order while another one is on its way, or could not be read', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox } = await ready({
      [LIST]: ({ url }: Call) =>
        url.searchParams.get('sortOrder') === 'Asc'
          ? new Promise((resolve) => {
              answer = resolve;
            })
          : { data: many(9, 1) },
    });
    expect(detail()).toBe('Lowest average ping first');
    choose('Sort by', 'fewest');
    expect(detail()).toBe('');
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(2));
    answer(status(403));
    await vi.waitFor(() => expect(alertText()).not.toBe(''));
    expect(detail()).toBe('');
  });

  // The answer to an earlier choice can arrive last. It must not win.
  it('shows the latest choice when an earlier one is slower', async () => {
    let release: (result: unknown) => void = () => undefined;
    const { roblox } = await ready({
      [LIST]: ({ url }: Call) =>
        url.searchParams.get('sortOrder') === 'Asc'
          ? new Promise((resolve) => {
              release = resolve;
            })
          : { data: many(9, 1) },
    });
    choose('Sort by', 'fewest');
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(2));
    choose('Sort by', 'most');
    await vi.waitFor(() => expect(counts()).toEqual(['9']));
    release({ data: many(1, 1) });
    await settle();
    await settle();
    expect(byName<HTMLSelectElement>('Sort by').value).toBe('most');
    expect(counts()).toEqual(['9']);
  });

  it('keeps only servers with room for all of you', async () => {
    await ready({
      [LIST]: { data: [server('a', { playing: 9 }), server('b', { playing: 5 }), server('c', { playing: 8 })] },
    });
    const sizes = $$<HTMLOptionElement>('option', byName('Free places')).map(textOf);
    expect(sizes).toEqual(['Room for 1', 'Room for 2', 'Room for 3', 'Room for 5', 'Room for 10']);
    choose('Free places', '2');
    await vi.waitFor(() => expect(counts()).toEqual(['5', '8']));
    choose('Free places', '5');
    await vi.waitFor(() => expect(counts()).toEqual(['5']));
    choose('Free places', '10');
    await vi.waitFor(() => expect(empty()).toBe('No servers with enough room right now.'));
  });

  it('shows twelve at a time and never a server twice', async () => {
    const { roblox } = await ready(
      { [LIST]: pages(many(1, 10), [...many(10, 1), ...many(11, 10)], many(21, 5)) },
      { sort: 'most' },
    );
    expect(rows()).toHaveLength(12);
    expect(more().hidden).toBe(false);
    expect(roblox.calls).toHaveLength(2);
    more().click();
    expect(more().disabled).toBe(true);
    await vi.waitFor(() => expect(rows()).toHaveLength(24));
    expect(more().disabled).toBe(false);
    more().click();
    await vi.waitFor(() => expect(rows()).toHaveLength(25));
    expect(counts()).toEqual(Array.from({ length: 25 }, (_, index) => String(index + 1)));
    expect(more().hidden).toBe(true);
    expect(roblox.calls).toHaveLength(3);
  });

  it('shows what is left of one answer without asking for more', async () => {
    const { roblox } = await ready({ [LIST]: { data: many(1, 13) } });
    expect(rows()).toHaveLength(12);
    more().click();
    await vi.waitFor(() => expect(rows()).toHaveLength(13));
    expect(more().hidden).toBe(true);
    expect(roblox.calls).toHaveLength(1);
  });

  it('looks a few pages further in one step, and says that there is more to look through', async () => {
    const full = (from: number) => many(from, 1, { playing: 1000 });
    const { roblox } = await ready({ [LIST]: pages(full(1), full(2), full(3), full(4), many(5, 1)) }, { sort: 'most' });
    expect(empty()).toBe('None of the 4 servers so far has enough room.');
    expect(roblox.calls).toHaveLength(4);
    expect(more().hidden).toBe(false);
    more().click();
    await vi.waitFor(() => expect(counts()).toEqual(['5']));
    expect(empty()).toBe('');
    expect(more().hidden).toBe(true);
  });

  it('looks further for the lowest ping too', async () => {
    await ready({ [LIST]: pages(many(1, 12), many(13, 2)) });
    expect(detail()).toBe('Lowest average ping first');
    expect(rows()).toHaveLength(12);
    more().click();
    await vi.waitFor(() => expect(rows()).toHaveLength(14));
  });

  it.each([
    ['no server at all', { data: [] }],
    ['only broken entries', { data: [{ id: 1 }, null] }],
  ])('says so when there is %s', async (_, answer) => {
    await ready({ [LIST]: answer });
    expect(empty()).toBe('No servers with enough room right now.');
  });

  it('skips one broken entry', async () => {
    await ready({ [LIST]: { data: [server('a', { playing: 3 }), { id: 'b' }] } });
    expect(counts()).toEqual(['3']);
  });

  it('offers another try when the first request fails', async () => {
    let down = true;
    await open({ [LIST]: () => (down ? status(500) : { data: many(1, 2) }) });
    await vi.waitFor(() => expect(alertText()).toBe('Something went wrong. Try again in a moment.'));
    down = false;
    byName('Try again').click();
    await vi.waitFor(() => expect(counts()).toEqual(['1', '2']));
    expect(alertText()).toBe('');
  });

  it('asks you to sign in when Roblox wants that', async () => {
    await open({ [LIST]: status(401) });
    await vi.waitFor(() => expect(alertText()).toBe('Sign in to Roblox to see this.'));
  });

  it('keeps the rows when a further page fails, and carries on after another try', async () => {
    let down = true;
    await ready({ [LIST]: pages(many(1, 12), () => (down ? status(500) : { data: many(13, 2) })) }, { sort: 'most' });
    more().click();
    await vi.waitFor(() => expect(alertText()).toBe('Something went wrong. Try again in a moment.'));
    expect(rows()).toHaveLength(12);
    expect(more().disabled).toBe(false);
    down = false;
    byName('Try again').click();
    await vi.waitFor(() => expect(rows()).toHaveLength(14));
    expect(alertText()).toBe('');
    expect(more().hidden).toBe(true);
  });

  // With nothing to show yet, a failed page must not read as "there are none".
  it('offers another try when a further page fails before anything fits', async () => {
    await ready({ [LIST]: pages(many(1, 1, { playing: 1000 }), status(500)) }, { sort: 'most' });
    expect(alertText()).toBe('Something went wrong. Try again in a moment.');
  });

  it('forgets old answers on Refresh', async () => {
    let turn = 0;
    const { roblox } = await ready({ [LIST]: () => ({ data: many(++turn, 1) }) });
    expect(counts()).toEqual(['1']);
    // As high as the choices beside it.
    expect(byName('Refresh').classList.contains('rn-small')).toBe(true);
    byName('Refresh').click();
    await vi.waitFor(() => expect(counts()).toEqual(['2']));
    expect(roblox.calls).toHaveLength(2);
  });

  it('joins a server, and shows it as one of your recent ones', async () => {
    const { vault } = await ready({ [LIST]: { data: [server('abc')] } });
    byName('Join', rows()[0]).click();
    expect(joined).toEqual([{ placeId: 20, serverId: 'abc' }]);
    await vi.waitFor(() => expect(recent()).toHaveLength(1));
    expect(await vault.servers.get()).toEqual([{ placeId: 20, serverId: 'abc', name: 'Game', at: NOW }]);
    expect($$('.rn-recent h3').map(textOf)).toEqual(['Your recent servers', 'All servers']);
    expect(textOf($('strong', recent()[0]))).toBe('Joined just now');
    expect($('strong', recent()[0]).title).toBe(moment(NOW));
  });

  it('keeps your three latest servers of this place at hand', async () => {
    const { vault } = await ready({ [LIST]: { data: [server('x')] } });
    const saved = (serverId: string, placeId = 20) => ({ placeId, serverId, name: 'Game', at: NOW - 3_600_000 });
    await vault.servers.set([saved('z', 99), saved('a'), saved('b'), saved('c'), saved('d')]);
    await vi.waitFor(() => expect(recent()).toHaveLength(3));
    expect(textOf($('strong', recent()[0]))).toBe('Joined 1 hour ago');

    byName('Join', recent()[2]).click();
    expect(joined).toEqual([{ placeId: 20, serverId: 'c' }]);
    await vi.waitFor(async () => expect((await vault.servers.get())[0]?.serverId).toBe('c'));

    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    byName('Copy a link to this server', recent()[0]).click();
    expect(copied).toHaveBeenCalledWith('https://www.roblox.com/games/start?placeId=20&gameInstanceId=c');

    await vault.servers.set([]);
    await vi.waitFor(() => expect($$('.rn-recent *')).toHaveLength(0));
  });

  it('copies a link to a server', async () => {
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await ready({ [LIST]: { data: [server('a b&c')] } });
    byName('Copy a link to this server', rows()[0]).click();
    expect(copied).toHaveBeenCalledWith('https://www.roblox.com/games/start?placeId=20&gameInstanceId=a+b%26c');
    await vi.waitFor(() => expect(textOf(document.querySelector('.rn-toast'))).toBe('Copied'));
  });

  it('neither shows nor saves recent servers when told not to remember', async () => {
    page(META + TAB);
    const vaultSeed = { placeId: 20, serverId: 'old', name: 'Game', at: 1 };
    await chrome.storage.local.set({ servers: [vaultSeed] });
    const { vault } = await run('serverBrowser', WHERE, { [LIST]: { data: [server('a')] } }, { remember: false });
    await vi.waitFor(() => expect(rows()).toHaveLength(1));
    byName('Join', rows()[0]).click();
    await settle();
    expect(joined).toHaveLength(1);
    expect(recent()).toHaveLength(0);
    expect(await vault.servers.get()).toEqual([vaultSeed]);
  });

  it('asks for nothing until the tab is on screen', async () => {
    FakeIntersections.visible = false;
    const { roblox } = await open({ [LIST]: { data: many(1, 1) } });
    await vi.waitFor(() => expect($$('.rn-servers')).toHaveLength(1));
    await settle();
    expect(roblox.calls).toHaveLength(0);
    FakeIntersections.show($('.rn-servers'));
    await vi.waitFor(() => expect(counts()).toEqual(['1']));
  });

  it('moves into the tab that Roblox draws again', async () => {
    await ready({ [LIST]: { data: many(1, 1) } });
    $('#game-instances').remove();
    page(TAB);
    await vi.waitFor(() => expect($$('#game-instances > .rn-servers')).toHaveLength(1));
    expect(counts()).toEqual(['1']);
  });

  it('leaves nothing behind when the page is left during the first request', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open({
      [LIST]: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await vi.waitFor(() => expect(roblox.to(LIST)).toHaveLength(1));
    stop();
    answer({ data: many(1, 1) });
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('shows no error when the page is left during a further page', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await ready(
      {
        [LIST]: pages(many(1, 12), () => {
          return new Promise((resolve) => {
            answer = resolve;
          });
        }),
      },
      { sort: 'most' },
    );
    const button = more();
    const panel = $('.rn-servers');
    button.click();
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(2));
    stop();
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    answer({ data: [] });
    expect($$('[role=alert]', panel)).toHaveLength(0);
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes everything away when turned off', async () => {
    const { vault } = await ready({ [LIST]: { data: many(1, 1) } });
    await vault.settings.update((saved) => ({ ...saved, serverBrowser: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    expect(textOf($('#game-instances'))).toBe('Roblox');
  });
});
