import { describe, expect, it, vi } from 'vitest';
import { hidingRule } from '../../../../src/features/home/hidden.ts';
import { $, $$, page, run } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { addCard, saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';

/** The ids of the elements that the rule would hide on this page. */
function hiddenBy(rule: string): string[] {
  if (!rule) return [];
  return $$(rule.slice(0, rule.indexOf('{'))).map((element) => element.id);
}

const places = (ids: number[]) => ({ places: ids, words: [] });
const link = (placeId: number) => `<a href="https://www.roblox.com/games/${placeId}/Name">x</a>`;
const entry = (placeId: number) => ({ universeId: placeId, placeId, name: `Place ${placeId}` });
const style = () => [...document.documentElement.children].filter((element) => element.tagName === 'STYLE');
const listeners = () => (chrome.storage.local.onChanged as unknown as { size: number }).size;

describe('hidingRule', () => {
  it('is empty when nothing is hidden', () => {
    expect(hidingRule(places([]))).toBe('');
  });

  it('removes cards from view', () => {
    expect(hidingRule(places([20]))).toMatch(/\{display:none!important\}$/);
  });

  it('hides every kind of card of the hidden experiences and nothing else', () => {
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
    expect(hiddenBy(hidingRule(places([20, 30])))).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });

  it.each([
    ['its own class', '<div class="game-card Sponsored-tile" id="paid">', ''],
    ['its own test id', '<div class="game-card" data-testid="sponsored-game" id="paid">', ''],
    ['a native ad inside', '<div class="game-card" id="paid">', '<span class="game-card-native-ad"></span>'],
    ['a sponsored label inside', '<div class="game-card" id="paid">', '<span data-testid="SponsoredLabel"></span>'],
  ])('never hides a paid card, marked by %s', (_, open, inside) => {
    page(`${open}${link(20)}${inside}</div>`);
    expect(hiddenBy(hidingRule(places([20])))).toEqual([]);
  });

  it('hides cards with a word in their name, large or small, but never a paid one', () => {
    const card = (id: string, name: string, more = '') =>
      `<div class="game-card" id="${id}">${link(1)}<div class="game-card-name" title="${name}"></div>${more}</div>`;
    page(
      card('a', 'Steal a BRAINROT') +
        card('b', 'Brain games') +
        card('c', 'brainrot tower') +
        card('paid', 'brainrot', '<i class="sponsored-label"></i>') +
        `<div class="game-tile" id="d"><a href="/games/5/x" title="Brainrot!">x</a></div>`,
    );
    expect(hiddenBy(hidingRule({ places: [], words: ['brainrot'] }))).toEqual(['a', 'c', 'd']);
  });

  it.each(['"]{} *{display:none}', "a'b\\", '</style><script>', '\n', '🎄 [x]'])('takes %j as text', (word) => {
    const rule = hidingRule({ places: [], words: [word] });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(rule);
    expect(sheet.cssRules.length).toBeLessThanOrEqual(1);
    expect(rule.match(/\{/g)?.length).toBe(rule.match(/\\\{/g) ? (rule.match(/\\\{/g)?.length ?? 0) + 1 : 1);
    expect(rule.endsWith('{display:none!important}')).toBe(true);
  });

  // Marks around or next to a nested card need selectors that happy-dom does not know: see tests/e2e/rules.spec.ts.
});

describe('hidden experiences', () => {
  it('writes one style rule for what is saved, without touching the cards', async () => {
    await saveElsewhere({ hidden: [entry(20)] });
    addCard(20, 'One');
    addCard(30, 'Two');
    const before = document.body.innerHTML;
    await run('hiddenExperiences', HOME);
    await vi.waitFor(() => expect(style()).toHaveLength(1));
    expect(style()[0]?.textContent).toBe(hidingRule(places([20])));
    expect(document.body.innerHTML).toBe(before);
    expect(hiddenBy(style()[0]?.textContent ?? '')).toContain('card-20');
    expect(hiddenBy(style()[0]?.textContent ?? '')).not.toContain('card-30');
  });

  it('follows what another tab hides and shows again', async () => {
    const { errors } = await run('hiddenExperiences', HOME);
    await vi.waitFor(() => expect(style()).toHaveLength(1));
    expect(style()[0]?.textContent).toBe('');
    await saveElsewhere({ hidden: [entry(20), entry(30)] });
    expect(style()[0]?.textContent).toBe(hidingRule(places([20, 30])));
    await saveElsewhere({ hidden: [] });
    expect(style()[0]?.textContent).toBe('');
    expect(errors).toEqual([]);
  });

  it('keeps the good entries of a damaged list', async () => {
    await saveElsewhere({ hidden: [{ placeId: 'x' }, entry(20), null] });
    await run('hiddenExperiences', HOME);
    await vi.waitFor(() => expect(style()[0]?.textContent).toBe(hidingRule(places([20]))));
  });

  it('puts its rule back when Roblox draws the page again', async () => {
    await run('hiddenExperiences', HOME);
    await vi.waitFor(() => expect(style()).toHaveLength(1));
    style()[0]?.remove();
    await vi.waitFor(() => expect(style()).toHaveLength(1));
  });

  it('takes its rule away and stops listening when turned off', async () => {
    await saveElsewhere({ hidden: [entry(20)] });
    const { stop } = await run('hiddenExperiences', HOME);
    await vi.waitFor(() => expect(style()).toHaveLength(1));
    await saveElsewhere({ settings: { hiddenExperiences: { on: false } } });
    expect($$('style')).toHaveLength(0);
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
    await vi.waitFor(() => expect($('style').textContent).toBe(hidingRule(places([20]))));
  });

  describe('of a creator', () => {
    const DAY = 24 * 60 * 60_000;
    const MADE = 'games /v2/groups/7/gamesV2';
    const maker = (at: number, more = {}) => ({ id: 7, type: 'Group', name: 'Studio', places: [20], at, ...more });
    const work = (id: number, placeVisits: number) => ({ rootPlace: { id }, placeVisits });
    const rules = async () =>
      ((await chrome.storage.local.get('rules'))['rules'] as { makers: { places: number[]; at: number }[] }).makers;

    it('are hidden like those that were chosen, together with words', async () => {
      await saveElsewhere({ hidden: [entry(5), entry(20)], rules: { words: ['tycoon'], makers: [maker(Date.now())] } });
      const { roblox } = await run('hiddenExperiences', HOME);
      await vi.waitFor(() => expect(style()[0]?.textContent).toBe(hidingRule({ places: [5, 20], words: ['tycoon'] })));
      expect(roblox.calls).toEqual([]);
      await saveElsewhere({ rules: { words: [], makers: [] } });
      expect(style()[0]?.textContent).toBe(hidingRule(places([5, 20])));
    });

    it('are looked up again after a day, for new ones', async () => {
      await saveElsewhere({ rules: { words: [], makers: [maker(Date.now() - DAY), maker(Date.now(), { id: 8 })] } });
      const { roblox, errors } = await run('hiddenExperiences', HOME, { [MADE]: { data: [work(20, 5), work(30, 9)] } });
      await vi.waitFor(() => expect(style()[0]?.textContent).toBe(hidingRule(places([30, 20]))));
      expect(roblox.calls).toHaveLength(1);
      expect((await rules()).map(({ places }) => places)).toEqual([[30, 20], [20]]);
      expect(errors).toEqual([]);
    });

    it('stay as they are known when Roblox does not answer', async () => {
      const old = Date.now() - DAY;
      await saveElsewhere({ rules: { words: [], makers: [maker(old)] } });
      const { roblox, errors } = await run('hiddenExperiences', HOME, { [MADE]: status(400) });
      await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(await rules()).toEqual([maker(old)]);
      expect(errors).toEqual([]);
    });
  });
});
