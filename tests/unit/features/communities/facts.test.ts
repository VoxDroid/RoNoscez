import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moment } from '../../../../src/core/format.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/communities/33/Name';
const INFO = 'groups /v1/groups/33';
const MADE = 'groups /v2/groups';
const GAMES = 'games /v1/games';
const WORKS = 'games /v2/groups/33/games';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const HEADER = '<div class="group-profile-header"><h1>Name</h1></div>';

const work = (id: number, name: string, placeVisits: number | undefined) => ({
  id,
  name,
  rootPlace: { id: id * 100 },
  placeVisits,
  created: '2024-01-01T12:00:00Z',
  updated: '2026-06-12T12:00:00Z',
});

const ROUTES = {
  [INFO]: { id: 33, name: 'Name', memberCount: 12_345 },
  [MADE]: { data: [{ created: '2019-03-02T12:00:00Z' }] },
  [GAMES]: { data: [] },
  [WORKS]: { data: [work(1, 'Small', 500), work(2, 'Big', 1_000_000), work(3, 'Mid', 4000)] },
};

const chips = () => $$('.group-profile-header .rn-pills .rn-pill, .group-profile-header .rn-pills button').map(textOf);
const rows = () =>
  $$('dialog article').map((row) => [textOf($('a', row)), textOf($('.rn-row-side strong', row)), textOf($('p', row))]);
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

async function open(routes: Record<string, unknown> = {}) {
  page(HEADER);
  return run('communityFacts', WHERE, { ...ROUTES, ...routes });
}

async function ready(routes: Record<string, unknown> = {}) {
  const running = await open(routes);
  await vi.waitFor(() => expect(chips()).toHaveLength(4));
  return running;
}

describe('community facts', () => {
  it('adds exact members, the date, the total visits and the id', async () => {
    const { roblox, errors } = await ready();
    // As on the screen: the facts, and then what can be pressed.
    expect(chips()).toEqual(['12,345 members', 'Since Mar 2, 2019', 'ID 33', '1M visits']);
    const since = $$('.group-profile-header .rn-pill')[1] as HTMLElement;
    expect(since.title).toBe(`${moment(Date.parse('2019-03-02T12:00:00Z'))} (7 years ago)`);
    expect(byName('1M visits').title).toBe('3 experiences');
    expect(roblox.to(MADE)[0]?.url.searchParams.get('groupIds')).toBe('33');
    expect(roblox.to(WORKS)[0]?.url.searchParams.get('accessFilter')).toBe('2');
    expect(errors).toEqual([]);
  });

  it('copies the id', async () => {
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await ready();
    byName('ID 33').click();
    expect(copied).toHaveBeenCalledWith('33');
  });

  it('counts one experience as one', async () => {
    await ready({ [WORKS]: { data: [work(1, 'Only', 5)] } });
    expect(byName('5 visits').title).toBe('1 experience');
  });

  it.each([
    [9999, []],
    [10_000, ['10,000 members']],
  ])('repeats %i members only where Roblox rounds them', async (memberCount, expected) => {
    const { roblox } = await open({ [INFO]: { id: 33, name: 'Name', memberCount } });
    await vi.waitFor(() => expect(roblox.to(MADE)).toHaveLength(1));
    await vi.waitFor(() => expect(chips()).toEqual([...expected, 'Since Mar 2, 2019', 'ID 33', '1M visits']));
  });

  it('says when there are more experiences than it counted', async () => {
    let turn = 0;
    const endless = () => ({ data: [work(++turn, 'One', 100)], nextPageCursor: String(turn) });
    const { roblox } = await ready({ [WORKS]: endless });
    expect(roblox.to(WORKS)).toHaveLength(10);
    expect(chips()[3]).toBe('1K+ visits');
  });

  it('adds up who is playing right now', async () => {
    const game = (id: number, playing: number) => ({
      id,
      rootPlaceId: id * 100,
      name: `G${id}`,
      creator: { id: 1, name: 'C', type: 'Group' },
      visits: 5,
      playing,
      maxPlayers: 10,
      created: '2024-01-01T12:00:00Z',
      updated: '2024-01-01T12:00:00Z',
    });
    await open({ [GAMES]: { data: [game(1, 1200), game(2, 34)] } });
    await vi.waitFor(() => expect(chips()).toContain('1,234 playing'));
    expect($$('.rn-pill').at(-1)?.title).toBe('Everybody who is in an experience of this community right now');
  });

  it('writes zero visits as 0', async () => {
    await ready({ [WORKS]: { data: [work(1, 'New', 0), work(2, 'Newer', undefined)] } });
    expect(chips()[3]).toBe('0 visits');
  });

  it('lists every experience, the most visited first', async () => {
    await ready();
    byName('1M visits').click();
    expect(textOf($('dialog h2'))).toBe('Experiences');
    expect(rows()).toEqual([
      ['Big', '1,000,000', 'Updated 3 days ago'],
      ['Mid', '4,000', 'Updated 3 days ago'],
      ['Small', '500', 'Updated 3 days ago'],
    ]);
    expect($('dialog article a').getAttribute('href')).toBe('/games/200/experience');
    expect($('dialog article p').title).toBe(moment(Date.parse('2026-06-12T12:00:00Z')));
    expect(textOf($('dialog article small'))).toBe('Visits');
  });

  it('adds up every page and shows twelve rows at first', async () => {
    const data = Array.from({ length: 12 }, (_, index) => work(index + 1, `W${index}`, 100));
    const { roblox } = await ready({
      [WORKS]: ({ url }: { url: URL }) =>
        url.searchParams.get('cursor') ? { data: [work(13, 'Last', 100)] } : { data, nextPageCursor: 'more' },
    });
    expect(chips()[3]).toBe('1.3K visits');
    expect(roblox.to(WORKS)).toHaveLength(2);
    byName('1.3K visits').click();
    expect(rows()).toHaveLength(12);
    byName('Show more', $('dialog')).click();
    expect(rows()).toHaveLength(13);
  });

  it('keeps a hostile name as text and skips a broken experience', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    await ready({ [WORKS]: { data: [work(1, hostile, 5), { id: 2, name: 'No place' }] } });
    byName('5 visits').click();
    expect(rows().map(([name]) => name)).toEqual([hostile]);
    expect($$('dialog article img')).toHaveLength(0);
  });

  it('says nothing about experiences or a date when there are none', async () => {
    const { roblox, errors } = await open({ [WORKS]: { data: [] }, [MADE]: { data: [] } });
    await vi.waitFor(() => expect(chips()).toEqual(['12,345 members', 'ID 33']));
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(3));
    await settle();
    expect(chips()).toEqual(['12,345 members', 'ID 33']);
    expect(errors).toEqual([]);
  });

  it.each([
    ['members', INFO, ['Since Mar 2, 2019', 'ID 33', '1M visits']],
    ['date', MADE, ['12,345 members', 'ID 33', '1M visits']],
    ['experiences', WORKS, ['12,345 members', 'Since Mar 2, 2019', 'ID 33']],
  ])('keeps the rest when the %s cannot be read', async (_, route, rest) => {
    const { errors } = await open({ [route]: status(500) });
    await vi.waitFor(() => expect(chips()).toEqual(rest));
    await vi.waitFor(() => expect(errors).toMatchObject([{ kind: 'server' }]));
  });

  it('waits for the header, and moves into the one that Roblox draws again', async () => {
    const { roblox } = await run('communityFacts', WHERE, ROUTES);
    await settle();
    expect(roblox.calls).toHaveLength(0);
    page(HEADER);
    await vi.waitFor(() => expect(chips()).toHaveLength(4));
    $('.group-profile-header').remove();
    page(HEADER);
    await vi.waitFor(() => expect(chips()).toHaveLength(4));
    expect($$('.rn-pills')).toHaveLength(1);
  });

  it('adds nothing when the page is left during a request', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open({
      [WORKS]: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await vi.waitFor(() => expect(roblox.to(WORKS)).toHaveLength(1));
    stop();
    answer(ROUTES[WORKS]);
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the pills and the dialog away when turned off', async () => {
    const { vault } = await ready();
    byName('1M visits').click();
    await vault.settings.update((saved) => ({ ...saved, communityFacts: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    expect(textOf($('.group-profile-header'))).toBe('Name');
  });
});
