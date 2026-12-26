import { describe, expect, it, vi } from 'vitest';
import { unwanted } from '../../../../src/core/hiding.ts';
import { createVault } from '../../../../src/core/vault.ts';
import { emptied, HIDING } from '../../../../src/features/home/hidden.ts';
import type { FakeStorage } from '../../../support/chrome.ts';
import { $, $$, page, run } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { addCard, saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';

/** The ids of the cards that are hidden on this page. */
const WRITTEN = HIDING + emptied('Everything here is hidden');
const gone = () => $$(HIDING.slice(0, HIDING.indexOf('{'))).map((element) => element.id);

const link = (placeId: number) => `<a href="https://www.roblox.com/games/${placeId}/Name">x</a>`;
const entry = (placeId: number) => ({ universeId: placeId, placeId, name: `Place ${placeId}` });
const style = () => [...document.documentElement.children].filter((element) => element.tagName === 'STYLE');
const listeners = () => (chrome.storage.local.onChanged as unknown as { size: number }).size;

/** Turns it on where these are hidden, and waits until it has looked at the page. */
async function hide(saved: Record<string, unknown>) {
  await saveElsewhere(saved);
  const running = await run('hiddenExperiences', HOME);
  await vi.waitFor(() => expect(style()).toHaveLength(1));
  return running;
}
const words = (...all: string[]) => ({ rules: { words: all, makers: [] } });
const named = (id: string, name: string, more = '') =>
  `<div class="game-card" id="${id}">${link(1)}<div class="game-card-name" title="${name}"></div>${more}</div>`;

describe('what is hidden', () => {
  it('is every kind of card of the hidden experiences and nothing else', async () => {
    page(`
      <div class="game-card" id="a">${link(20)}</div>
      <div class="game-tile" id="b">${link(20)}</div>
      <div class="grid-tile" id="c">${link(30)}</div>
      <div class="hover-game-tile" id="d">${link(30)}</div>
      <div data-testid="wide-game-tile" id="e">${link(20)}</div>
      <div data-testid="game-tile" id="f">${link(20)}</div>
      <div class="game-card" id="g"><a href="https://www.roblox.com/games/20">x</a></div>
      <div class="game-card" id="h"><a href="https://www.roblox.com/games/20?from=community">x</a></div>
      <div class="game-card" id="other">${link(40)}</div>
      <div class="game-card" id="longer">${link(200)}</div>
      <div class="game-card" id="shorter">${link(2)}</div>
      <div class="rn-tile" id="ours">${link(20)}</div>
      <div id="row">${link(20)}</div>
    `);
    await hide({ hidden: [entry(20), entry(30)] });
    expect(gone()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });

  it.each([
    ['its own class', '<div class="game-card Sponsored-tile" id="paid">', ''],
    ['its own test id', '<div class="game-card" data-testid="sponsored-game" id="paid">', ''],
    ['a native ad inside', '<div class="game-card" id="paid">', '<span class="game-card-native-ad"></span>'],
    ['a sponsored label inside', '<div class="game-card" id="paid">', '<span data-testid="SponsoredLabel"></span>'],
    ['nothing but its address', '<div class="game-card" id="paid">', '<a href="/games/20/x?isAd=true">x</a>'],
  ])('is never a paid card, marked by %s', async (_, open, inside) => {
    page(`${open}${link(20)}${inside}</div>`);
    await hide({ hidden: [entry(20)] });
    expect(gone()).toEqual([]);
  });

  it('is what has a word in its name, large or small, but never a paid one', async () => {
    page(
      named('a', 'Steal a BRAINROT') +
        named('b', 'Brain games') +
        named('c', 'brainrot tower') +
        named('paid', 'brainrot', '<i class="sponsored-label"></i>') +
        `<div class="game-tile" id="d"><a href="/games/5/x" title="Brainrot!">x</a></div>`,
    );
    await hide(words('brainrot'));
    expect(gone()).toEqual(['a', 'c', 'd']);
  });

  it.each([
    ['кот', 'КОТ в городе'],
    ['КОТ', 'кот'],
    ['école', 'ÉCOLE'],
    ['σας', 'ΣΑΣ'],
    ['e\u0301cole', 'École'],
  ])('has %s in a name such as %s', async (word, name) => {
    page(named('a', name));
    await hide(words(word));
    expect(gone()).toEqual(['a']);
  });

  it.each(['"]{} *{display:none}', "a'b\\", '</style><script>', '🎄 [x]'])('takes %j as text', async (word) => {
    page(named('other', 'Other'));
    addCard(5, 'One');
    $('#other .game-card-name').title = `a ${word} b`;
    await hide(words(word));
    expect(gone()).toEqual(['other']);
    // What somebody typed is nowhere in the page.
    expect(style()[0]?.textContent).toBe(WRITTEN);
  });

  // Marks around or next to a nested card need selectors that happy-dom does not know: see tests/e2e/rules.spec.ts.
});

describe('hidden experiences', () => {
  it('writes one style rule and marks what is unwanted', async () => {
    addCard(20, 'One');
    addCard(30, 'Two');
    await hide({ hidden: [entry(20)] });
    expect(style()[0]?.textContent).toBe(WRITTEN);
    expect(gone()).toContain('card-20');
    expect(gone()).not.toContain('card-30');
  });

  it('looks at a card again when Roblox uses it for another experience', async () => {
    page(named('a', 'One') + named('b', 'Two'));
    await hide({ hidden: [entry(20)], ...words('three') });
    expect(gone()).toEqual([]);
    $('#a a').setAttribute('href', '/games/20/x');
    $('#b .game-card-name').title = 'Three';
    await vi.waitFor(() => expect(gone()).toEqual(['a', 'b']));
    $('#a a').setAttribute('href', '/games/21/x');
    $('#b').title = 'three';
    await vi.waitFor(() => expect(gone()).toEqual(['b']));
  });

  it('looks at cards that come later', async () => {
    page('<div id="list"></div>');
    await hide({ hidden: [entry(20)] });
    $('#list').innerHTML = `<div class="game-card" id="late">${link(20)}</div>`;
    await vi.waitFor(() => expect(gone()).toEqual(['late']));
  });

  it('follows what another tab hides and shows again', async () => {
    page(named('a', 'One'));
    const { errors } = await hide({});
    await saveElsewhere({ hidden: [entry(1)] });
    expect(gone()).toEqual(['a']);
    await saveElsewhere({ hidden: [] });
    expect(gone()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('keeps the good entries of a damaged list', async () => {
    page(named('a', 'One') + named('b', 'Two'));
    await hide({ hidden: [{ placeId: 'x' }, entry(1), null], ...words('', ' ') });
    expect(gone()).toEqual(['a', 'b']);
    await saveElsewhere({ hidden: [] });
    // An empty word would be in every name.
    expect(gone()).toEqual([]);
  });

  it('puts its rule back when Roblox draws the page again', async () => {
    await run('hiddenExperiences', HOME);
    await vi.waitFor(() => expect(style()).toHaveLength(1));
    style()[0]?.remove();
    await vi.waitFor(() => expect(style()).toHaveLength(1));
  });

  it('takes its rule away and stops listening when turned off', async () => {
    page(named('a', 'One'));
    const { stop } = await hide({ hidden: [entry(1)] });
    expect(gone()).toEqual(['a']);
    await saveElsewhere({ settings: { hiddenExperiences: { on: false } } });
    expect($$('style')).toHaveLength(0);
    expect($$('[data-rn-unwanted]')).toHaveLength(0);
    stop();
    expect(listeners()).toBe(0);
  });

  // hidden.ts: the storage listener is added after an await, when the signal may already
  // have ended, and Cell.onChange (core/vault.ts) then never removes it.
  it('leaves no listener behind when it ends while it is still starting', async () => {
    const { stop } = await run('hiddenExperiences', HOME);
    stop();
    await new Promise((resolve) => setTimeout(resolve));
    expect($$('style')).toHaveLength(0);
    expect(listeners()).toBe(0);
  });

  it('works on pages that have no body content yet', async () => {
    await saveElsewhere({ hidden: [entry(20)] });
    await run('hiddenExperiences', 'https://www.roblox.com/charts');
    await vi.waitFor(() => expect($('style').textContent).toBe(WRITTEN));
  });

  describe('of a creator', () => {
    const DAY = 24 * 60 * 60_000;
    const MADE = 'games /v2/groups/7/gamesV2';
    const maker = (at: number, more = {}) => ({ id: 7, type: 'Group', name: 'Studio', places: [20], at, ...more });
    const work = (id: number) => ({ rootPlace: { id } });
    const rules = async () =>
      ((await chrome.storage.local.get('rules'))['rules'] as { makers: { places: number[]; at: number }[] }).makers;

    it('are hidden like those that were chosen, together with words', async () => {
      page(named('a', 'One') + named('b', 'My tycoon').replaceAll('/1/', '/2/') + named('c', 'Three').replaceAll('/1/', '/20/'));
      const { roblox } = await hide({ hidden: [entry(1)], rules: { words: ['tycoon'], makers: [maker(Date.now())] } });
      expect(gone()).toEqual(['a', 'b', 'c']);
      expect(roblox.calls).toEqual([]);
      await saveElsewhere({ rules: { words: [], makers: [] } });
      expect(gone()).toEqual(['a']);
    });

    it('are looked up again after a day, and new ones are added to those that are known', async () => {
      await saveElsewhere({ rules: { words: [], makers: [maker(Date.now() - DAY), maker(Date.now(), { id: 8 })] } });
      const { roblox, errors } = await run('hiddenExperiences', HOME, { [MADE]: { data: [work(30)], nextPageCursor: 'more' } });
      await vi.waitFor(async () => expect((await rules()).map(({ places }) => places)).toEqual([[30, 20], [20]]));
      // The newest ones come first, so the first answer has them all.
      expect(roblox.calls).toHaveLength(1);
      expect(errors).toEqual([]);
    });

    it('stay as they are known when Roblox does not answer, and are not asked about again that day', async () => {
      await saveElsewhere({ rules: { words: [], makers: [maker(Date.now() - DAY)] } });
      const { roblox, errors, stop } = await run('hiddenExperiences', HOME, { [MADE]: status(400) });
      await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect((await rules())[0]?.places).toEqual([20]);
      expect(Date.now() - ((await rules())[0]?.at ?? 0)).toBeLessThan(DAY);
      stop();
      const again = await run('hiddenExperiences', HOME, { [MADE]: status(400) });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(again.roblox.calls).toEqual([]);
      expect(errors).toEqual([]);
    });

    it('are looked up for a few creators at a time, those that waited longest first', async () => {
      const old = (days: number) => maker(Date.now() - days * DAY, { id: days });
      await saveElsewhere({ rules: { words: [], makers: [1, 5, 3, 4, 2].map(old) } });
      const { roblox } = await run('hiddenExperiences', HOME, { 'games /v2/groups/*': { data: [] } });
      await vi.waitFor(() => expect(roblox.calls).toHaveLength(3));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(roblox.calls.map(({ url }) => url.pathname.split('/')[3])).toEqual(['5', '4', '3']);
    });
  });
});

describe('cards of other kinds, and lists with nothing left', () => {
  const favorite = (id: string, placeId: number, name: string) =>
    `<li class="list-item item-card place-item" id="${id}"><a class="item-card-link" href="/games/${placeId}/Name"><div class="item-card-name" title="${name}">${name}</div></a></li>`;

  it('include the places among favorites, by their address and by a word, but no private server', async () => {
    page(
      favorite('a', 20, 'Tower') +
        favorite('b', 30, 'Kite run') +
        favorite('c', 40, 'Cafe') +
        `<li class="item-card" id="server"><a href="/games/20#!/game-instances"><div class="item-card-name" title="Kite">Kite</div></a></li>`,
    );
    await hide({ hidden: [entry(20)], ...words('kite') });
    expect(gone()).toEqual(['a', 'b']);
  });

  const card = (placeId: number, name: string, more = '') =>
    `<li class="game-card ${more}"><a href="/games/${placeId}/Name"><div class="game-card-name" title="${name}">${name}</div></a></li>`;
  /** The lists that say that everything in them is hidden. */
  const said = () => $$(emptied('x').split('::after')[0] as string).map((list) => list.id);

  // By their addresses only: the made-up browser gets names inside :has() wrong. See tests/e2e/rules.spec.ts for those.
  it('say why nothing is under their heading, only when every card in them is hidden', async () => {
    page(
      `<ul class="hlist" id="all">${card(20, 'One')}${card(30, 'Kite')}</ul>` +
        `<div class="game-grid" id="grid">${card(20, 'One')}</div>` +
        `<div class="css-1-carouselContainer" id="carousel">${card(30, 'Kite')}</div>` +
        `<ul class="hlist" id="some">${card(20, 'One')}${card(50, 'Stays')}</ul>` +
        `<ul class="hlist" id="paid">${card(20, 'One')}${card(30, 'Kite', 'sponsored')}</ul>` +
        `<ul class="hlist" id="none">${card(50, 'Stays')}</ul>` +
        // Pinned experiences stay in sight, so their row has nothing to explain.
        `<ul class="hlist" id="pins"><li><a href="/games/20/Name">One</a></li></ul>`,
    );
    await hide({ hidden: [entry(20), entry(30)] });
    expect(said()).toEqual(['all', 'grid', 'carousel']);
  });

  it('say it in a carousel such as the recommendations too', async () => {
    page(
      `<div class="game-carousel" id="recommended"><div class="game-tile"><a href="/games/20/Name">x</a></div></div>` +
        `<div class="game-carousel" id="left"><div class="game-tile">${card(50, 'Stays')}</div></div>`,
    );
    await hide({ hidden: [entry(20)] });
    expect(said()).toEqual(['recommended']);
  });

  it('say nothing while an event is still in sight, although it leads elsewhere', async () => {
    const gone = `<li class="game-tile"><a href="/games/20/Name">x</a></li>`;
    const event = `<li class="hover-game-tile"><a href="/events/1"><div class="game-card-name">Stays</div></a></li>`;
    page(`<ul class="hlist" id="with">${gone}${event}</ul><ul class="hlist" id="without">${gone}</ul>`);
    await hide({ hidden: [entry(20)] });
    expect(said()).toEqual(['without']);
  });

  it('has the words as text in the style, whatever is in them', () => {
    expect(emptied('a "quote" \\ back')).toContain('::after{content:"a \\"quote\\" \\\\ back";');
  });
});

describe('the switch of another feature', () => {
  it('is followed by every list of RoNoscez without loading the page again', async () => {
    const vault = createVault((chrome.storage.local as unknown as FakeStorage).area);
    await vault.hidden.set([entry(20)]);
    await vault.settings.set({ hiddenExperiences: { on: false } });
    const controller = new AbortController();
    let on = false;
    const told: number[][] = [];
    const first = await unwanted(
      vault,
      () => on,
      controller.signal,
      (now) => told.push(now.places),
    );
    expect(first.places).toEqual([]);
    // Nothing to tell while it stays off.
    await vault.hidden.set([entry(20), entry(30)]);
    await vault.settings.set({ hiddenExperiences: { on: false }, pins: { on: false } });
    expect(told).toEqual([]);
    on = true;
    await vault.settings.set({});
    expect(told).toEqual([[20, 30]]);
    // Another switch changes nothing here.
    await vault.settings.set({ pins: { on: false } });
    expect(told).toHaveLength(1);
    on = false;
    await vault.settings.set({});
    expect(told).toEqual([[20, 30], []]);
    controller.abort();
    on = true;
    await vault.settings.set({ pins: { on: false } });
    expect(told).toHaveLength(2);
  });

  it('is told nothing while the feature that asked is ending in the same change', async () => {
    const vault = createVault((chrome.storage.local as unknown as FakeStorage).area);
    const controller = new AbortController();
    const told: unknown[] = [];
    let on = false;
    // As the runtime does, which hears of the change first.
    vault.settings.onChange(() => controller.abort(), new AbortController().signal);
    await unwanted(
      vault,
      () => on,
      controller.signal,
      (now) => told.push(now),
    );
    on = true;
    await vault.settings.set({ pins: { on: false } });
    expect(told).toEqual([]);
  });
});
