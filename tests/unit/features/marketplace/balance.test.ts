import { describe, expect, it, vi } from 'vitest';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { pause, saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const BALANCE = 'economy /v1/users/*/currency';
const AMOUNT = '<span id="nav-robux-amount" class="text-robux">1K+</span>';

const rounded = () => $('#nav-robux-amount');
/** What is on the screen of ours. */
const exact = () => $$('.rn-balance:not(.rn-replaced)').map(textOf);
const header = () => page(`<nav id="nav">${AMOUNT}</nav>`);
const turnOff = () => saveElsewhere({ settings: { exactRobux: { on: false } } });

/** One answer after the other; the last one is repeated. */
function answers(...list: unknown[]) {
  return { [BALANCE]: () => (list.length > 1 ? list.shift() : list[0]) };
}

async function start(routes: Record<string, unknown> = answers({ robux: 1234 })) {
  signIn(7);
  header();
  const running = await run('exactRobux', HOME, routes);
  await vi.waitFor(() => expect(exact()).toHaveLength(1));
  return running;
}

describe('exact Robux', () => {
  it('waits for the part of the page that says who is signed in', async () => {
    const body = document.body;
    body.remove();
    const { errors } = await run('exactRobux', HOME, answers({ robux: 12 }));
    signIn(7);
    await pause(5);
    document.documentElement.append(body);
    header();
    await vi.waitFor(() => expect(exact()).toEqual(['12']));
    expect(errors).toEqual([]);
  });

  it('looks again when someone comes back to the tab or points at it', async () => {
    const { roblox } = await start(answers({ robux: 1 }, { robux: 2 }, { robux: 3 }));
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await pause(600);
    expect(roblox.to(BALANCE)).toHaveLength(1);
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(exact()).toEqual(['2']));
    $('.rn-balance').dispatchEvent(new Event('pointerenter'));
    await vi.waitFor(() => expect(exact()).toEqual(['3']));
  });

  it('asks once while the number counts up', async () => {
    const { roblox } = await start(answers({ robux: 1 }, { robux: 100 }));
    for (let count = 2; count <= 40; count++) {
      rounded().textContent = `${count}K+`;
      await pause(1);
    }
    await vi.waitFor(() => expect(exact()).toEqual(['100']));
    expect(roblox.to(BALANCE)).toHaveLength(2);
  });

  it('writes the full balance after the rounded one', async () => {
    const { roblox, errors } = await start();
    const full = $('.rn-balance');
    expect(full.textContent).toBe('1,234');
    expect(full.previousElementSibling).toBe(rounded());
    expect(full.className).toBe('text-robux rn-balance');
    expect(rounded().classList.contains('rn-replaced')).toBe(true);
    expect(rounded().textContent).toBe('1K+');
    expect(roblox.calls.map((call) => call.url.href)).toEqual(['https://economy.roblox.com/v1/users/7/currency']);
    expect(errors).toEqual([]);
  });

  it('works on any page, and when Roblox draws the header late', async () => {
    signIn(7);
    await run('exactRobux', 'https://www.roblox.com/upgrades/robux', answers({ robux: 0 }));
    expect(exact()).toEqual([]);
    header();
    await vi.waitFor(() => expect(exact()).toEqual(['0']));
  });

  it.each([
    ['signed out', null],
    ['signed in as nobody', 0],
  ])('does nothing when %s', async (_, user) => {
    if (user !== null) signIn(user);
    header();
    const { roblox } = await run('exactRobux', HOME, answers({ robux: 5 }));
    await pause(10);
    expect(roblox.calls).toEqual([]);
    expect($('#nav').innerHTML).toBe(AMOUNT);
  });

  it('steps aside when Roblox writes the whole number itself', async () => {
    const { roblox } = await start(answers({ robux: 1234 }, { robux: 5000 }));
    rounded().textContent = '900';
    await vi.waitFor(() => expect(exact()).toEqual([]));
    expect(rounded().classList.contains('rn-replaced')).toBe(false);
    expect(roblox.to(BALANCE)).toHaveLength(1);
    rounded().textContent = '5K+';
    await vi.waitFor(() => expect(exact()).toEqual(['5,000']));
    expect(rounded().classList.contains('rn-replaced')).toBe(true);
  });

  it('looks again when Roblox changes its own number', async () => {
    const { roblox } = await start(answers({ robux: 1234 }, { robux: 1900 }, { robux: 7_000_000 }));
    rounded().textContent = '1.9K+';
    await vi.waitFor(() => expect(exact()).toEqual(['1,900']));
    (rounded().firstChild as Text).data = '7M+';
    await vi.waitFor(() => expect(exact()).toEqual(['7,000,000']));
    expect(roblox.to(BALANCE)).toHaveLength(3);
  });

  it.each([
    ['is busy', status(429)],
    ['turns the person away', status(401)],
    ['makes no sense', { robux: 'lots' }],
  ])('leaves the rounded number when Roblox %s, without a complaint', async (_, answer) => {
    signIn(7);
    header();
    const { errors, roblox } = await run('exactRobux', HOME, { [BALANCE]: answer });
    await vi.waitFor(() => expect(roblox.calls.length).toBeGreaterThan(0));
    await pause(10);
    expect(exact()).toEqual([]);
    expect(rounded().className).toBe('text-robux');
    expect(errors).toEqual([]);
  });

  it('reports what is not the fault of Roblox', async () => {
    signIn(7);
    header();
    const { api, errors } = await run('exactRobux', 'https://www.roblox.com/home', answers({ robux: 1 }));
    await vi.waitFor(() => expect(exact()).toEqual(['1']));
    vi.spyOn(api.money, 'balance').mockRejectedValue(new Error('ours'));
    $('#nav').remove();
    header();
    await vi.waitFor(() => expect(errors).toMatchObject([{ message: 'ours' }]));
  });

  it('keeps the last number when looking again fails', async () => {
    const { roblox, errors } = await start(answers({ robux: 1234 }, status(500)));
    rounded().textContent = '2K+';
    await vi.waitFor(() => expect(roblox.to(BALANCE)).toHaveLength(4));
    await pause();
    expect(exact()).toEqual(['1,234']);
    expect(errors).toEqual([]);
  });

  it('puts its number back when Roblox drops it', async () => {
    await start();
    $('.rn-balance').remove();
    await vi.waitFor(() => expect(exact()).toEqual(['1,234']));
  });

  it('shows one balance after Roblox draws the whole header again', async () => {
    await start(answers({ robux: 1234 }));
    $('#nav').remove();
    header();
    await vi.waitFor(() => expect(rounded().classList.contains('rn-replaced')).toBe(true));
    expect(exact()).toEqual(['1,234']);
  });

  // balance.ts: the number that was added stays behind when only Roblox's element is
  // replaced, so the header shows two balances, the first one out of date.
  it('shows one balance after Roblox replaces only its own number', async () => {
    await start(answers({ robux: 1234 }));
    const next = document.createElement('span');
    next.id = 'nav-robux-amount';
    next.textContent = '2K+';
    rounded().replaceWith(next);
    await vi.waitFor(() => expect(next.classList.contains('rn-replaced')).toBe(true));
    expect(exact()).toHaveLength(1);
  });

  // balance.ts: two lookups can run at once and whichever answers last wins.
  it('keeps the newest balance when answers arrive in the wrong order', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { roblox } = await start(answers({ robux: 1 }, new Promise((resolve) => (late = resolve)), { robux: 3 }));
    rounded().textContent = 'second';
    await vi.waitFor(() => expect(roblox.to(BALANCE)).toHaveLength(2));
    rounded().textContent = 'third';
    await vi.waitFor(() => expect(exact()).toEqual(['3']));
    late({ robux: 2 });
    await pause();
    expect(exact()).toEqual(['3']);
  });

  it('gives the header back when turned off, and stops looking', async () => {
    const { roblox } = await start();
    await turnOff();
    expect($('#nav').innerHTML).toBe(AMOUNT);
    rounded().textContent = '3K+';
    await pause(10);
    expect(roblox.to(BALANCE)).toHaveLength(1);
  });

  it('adds nothing when it is turned off while Roblox is still answering', async () => {
    signIn(7);
    header();
    let late: (value: unknown) => void = () => undefined;
    const { errors, roblox } = await run('exactRobux', HOME, { [BALANCE]: () => new Promise((resolve) => (late = resolve)) });
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    await turnOff();
    late({ robux: 5 });
    await pause(10);
    expect($('#nav').innerHTML).toBe(AMOUNT);
    expect(errors).toEqual([]);
  });
});
