import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ASK, PAUSE } from '../../../../src/ui/peek.ts';
import { $, $$, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { addCard, addElsewhere, experience, hover, saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const UNIVERSE = 'apis /universes/v1/places/*/universe';
const GAMES = 'games /v1/games';
const VOTES = 'games /v1/games/votes';

/** Place 20 belongs to universe 200, and so on. */
function routes(extra: Record<string, unknown> = {}, details: Record<string, unknown> = {}) {
  const ids = (call: { url: URL }) => (call.url.searchParams.get('universeIds') ?? '').split(',').map(Number);
  return {
    [UNIVERSE]: (call: { url: URL }) => ({ universeId: Number(call.url.pathname.split('/')[4]) * 10 }),
    [GAMES]: (call: { url: URL }) => ({ data: ids(call).map((id) => experience(id, details)) }),
    [VOTES]: (call: { url: URL }) => ({ data: ids(call).map((id) => ({ id, upVotes: 9, downVotes: 1 })) }),
    ...extra,
  };
}

const windows = () => $$('.rn-peek');
const read = () => $$('.rn-peek .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))]);
/** The pause, and then the time that lookups take to be collected into one. */
const rest = () => vi.advanceTimersByTimeAsync(PAUSE + 50);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-10T12:00:00Z'));
});

describe('peek', () => {
  it('is above everything else', async () => {
    const show = vi.spyOn(HTMLElement.prototype, 'showPopover');
    const link = addCard(20, 'One');
    await run('cardPeek', HOME, routes());
    hover(link);
    await rest();
    expect(show.mock.contexts).toEqual([$('.rn-peek')]);
  });

  it('waits until the pointer rests on a card', async () => {
    const link = addCard(20, 'One');
    const { roblox } = await run('cardPeek', HOME, routes());
    hover(link);
    await vi.advanceTimersByTimeAsync(ASK - 1);
    expect(roblox.calls).toHaveLength(0);
    // It asks before it shows, so that most of it is there by then.
    await vi.advanceTimersByTimeAsync(PAUSE - ASK);
    expect(roblox.calls).not.toHaveLength(0);
    expect(windows()).toHaveLength(0);
    await rest();
    expect(windows()).toHaveLength(1);
  });

  it('shows the numbers of the experience', async () => {
    const link = addCard(20, 'One');
    await run('cardPeek', HOME, routes({}, { favoritedCount: 45_600 }));
    hover(link);
    await rest();
    const peek = $('.rn-peek');
    expect(peek.getAttribute('role')).toBe('tooltip');
    expect(peek.parentElement).toBe(document.body);
    expect(textOf($('strong', peek))).toBe('Experience 200');
    expect(textOf($('p', peek))).toBe('By Builder · Adventure');
    expect(read()).toEqual([
      ['Playing', '1,234'],
      ['Rating', '90%'],
      ['Visits', '2.5M'],
      ['Server size', '20'],
      ['Updated', '3 days ago'],
      ['Created', '6 years ago'],
      ['Favorites', '45.6K'],
    ]);
  });

  it('leaves out a rating without votes and a missing genre', async () => {
    const link = addCard(20, 'One');
    await run('cardPeek', HOME, routes({ [VOTES]: { data: [{ id: 200, upVotes: 0, downVotes: 0 }] } }, { genre_l1: '' }));
    hover(link);
    await rest();
    expect(textOf($('.rn-peek p'))).toBe('By Builder');
    expect(read().map(([label]) => label)).toEqual(['Playing', 'Visits', 'Server size', 'Updated', 'Created', 'Favorites']);
  });

  it('opens under the card', async () => {
    const link = addCard(20, 'One');
    vi.spyOn(link, 'getBoundingClientRect').mockReturnValue({ top: 20, bottom: 100, left: 50 } as DOMRect);
    await run('cardPeek', HOME, routes());
    hover(link);
    await rest();
    expect([$('.rn-peek').style.top, $('.rn-peek').style.left]).toEqual(['108px', '50px']);
  });

  it('shows for the keyboard too', async () => {
    const link = addCard(20, 'One');
    await run('cardPeek', HOME, routes());
    link.focus();
    await rest();
    expect(windows()).toHaveLength(1);
  });

  it('asks nothing when the pointer only passes over', async () => {
    const link = addCard(20, 'One');
    const elsewhere = addElsewhere();
    const { roblox } = await run('cardPeek', HOME, routes());
    hover(link);
    await vi.advanceTimersByTimeAsync(ASK - 1);
    hover(elsewhere);
    await rest();
    expect(roblox.calls).toHaveLength(0);
  });

  it('closes on leaving and on scroll', async () => {
    const link = addCard(20, 'One');
    const elsewhere = addElsewhere();
    await run('cardPeek', HOME, routes());
    hover(link);
    await rest();
    hover(elsewhere);
    expect(windows()).toHaveLength(0);
    hover(link);
    await rest();
    document.dispatchEvent(new Event('scroll'));
    expect(windows()).toHaveLength(0);
  });

  it('stays with a card that has the focus when the page scrolls to it', async () => {
    const link = addCard(20, 'One');
    await run('cardPeek', HOME, routes());
    link.focus();
    document.dispatchEvent(new Event('scroll'));
    await rest();
    expect(windows()).toHaveLength(1);
    vi.spyOn(link, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 40, 150, 150));
    document.dispatchEvent(new Event('scroll'));
    expect([windows()[0]?.style.left, windows()[0]?.style.top]).toEqual(['100px', '198px']);
  });

  it('is tied to its card for screen readers, and goes with Escape', async () => {
    const link = addCard(20, 'One');
    await run('cardPeek', HOME, routes());
    link.focus();
    await rest();
    expect($(`#${link.getAttribute('aria-describedby')}`)).toBe(windows()[0]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(windows()).toHaveLength(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(windows()).toHaveLength(0);
    expect(link.hasAttribute('aria-describedby')).toBe(false);
  });

  it('leaves a description that Roblox gave alone', async () => {
    const link = addCard(20, 'One');
    link.setAttribute('aria-describedby', 'theirs');
    await run('cardPeek', HOME, routes());
    hover(link);
    await rest();
    expect(windows()).toHaveLength(1);
    hover(addElsewhere());
    expect(link.getAttribute('aria-describedby')).toBe('theirs');
  });

  it('shows one window at a time, for the card under the pointer', async () => {
    const one = addCard(20, 'One');
    const two = addCard(30, 'Two');
    await run('cardPeek', HOME, routes());
    hover(one);
    await rest();
    hover(two);
    expect(windows()).toHaveLength(0);
    await rest();
    expect(windows().map((peek) => textOf($('strong', peek)))).toEqual(['Experience 300']);
  });

  it.each([
    ['nothing else', false],
    ['another card', true],
  ])('drops an answer that arrives after the pointer moved to %s', async (_, toCard) => {
    const one = addCard(20, 'One');
    const next = toCard ? addCard(30, 'Two') : addElsewhere();
    let late: (value: unknown) => void = () => undefined;
    await run(
      'cardPeek',
      HOME,
      routes({
        [UNIVERSE]: (call: { url: URL }) =>
          call.url.pathname.includes('/20/') ? new Promise((resolve) => (late = resolve)) : { universeId: 300 },
      }),
    );
    hover(one);
    await rest();
    hover(next);
    await rest();
    late({ universeId: 200 });
    await rest();
    expect(windows().map((peek) => textOf($('strong', peek)))).toEqual(toCard ? ['Experience 300'] : []);
  });

  it.each([
    ['Roblox fails to name the universe', { [UNIVERSE]: status(500) }],
    ['the place belongs to no experience', { [UNIVERSE]: { universeId: null } }],
    ['the details fail', { [GAMES]: status(500) }],
    ['the votes fail', { [VOTES]: status(429) }],
    ['there are no details', { [GAMES]: { data: [] } }],
  ])('shows nothing, and reports nothing, when %s', async (_, broken) => {
    const link = addCard(20, 'One');
    const { errors } = await run('cardPeek', HOME, routes(broken));
    hover(link);
    await vi.advanceTimersByTimeAsync(5000);
    expect(windows()).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const link = addCard(20, 'One');
    await run('cardPeek', HOME, routes({}, { name, creator: { id: 1, name, type: 'Group' }, genre_l1: name }));
    hover(link);
    await rest();
    expect(textOf($('.rn-peek strong'))).toBe(name);
    expect(textOf($('.rn-peek p'))).toBe(`By ${name} · ${name}`);
    expect($$('.rn-peek img')).toHaveLength(0);
  });

  it('closes and stays closed when turned off', async () => {
    const link = addCard(20, 'One');
    const other = addCard(30, 'Two');
    const { roblox } = await run('cardPeek', HOME, routes());
    hover(link);
    await rest();
    await saveElsewhere({ settings: { cardPeek: { on: false } } });
    expect(windows()).toHaveLength(0);
    const before = roblox.calls.length;
    hover(other);
    await rest();
    expect(roblox.calls).toHaveLength(before);
    expect(windows()).toHaveLength(0);
  });

  it('shows nothing when turned off while Roblox is still answering', async () => {
    const link = addCard(20, 'One');
    let late: (value: unknown) => void = () => undefined;
    const { errors, stop } = await run('cardPeek', HOME, routes({ [GAMES]: () => new Promise((resolve) => (late = resolve)) }));
    hover(link);
    await rest();
    stop();
    late({ data: [experience(200)] });
    await rest();
    expect(windows()).toHaveLength(0);
    expect(errors).toEqual([]);
  });
});
