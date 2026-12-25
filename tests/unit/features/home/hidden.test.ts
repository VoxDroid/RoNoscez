import { describe, expect, it, vi } from 'vitest';
import { hidingRule } from '../../../../src/features/home/hidden.ts';
import { $, $$, page, run } from '../../../support/feature.ts';
import { addCard, saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';

/** The ids of the elements that the rule would hide on this page. */
function hiddenBy(rule: string): string[] {
  if (!rule) return [];
  return $$(rule.slice(0, rule.indexOf('{'))).map((element) => element.id);
}

const link = (placeId: number) => `<a href="https://www.roblox.com/games/${placeId}/Name">x</a>`;
const entry = (placeId: number) => ({ universeId: placeId, placeId, name: `Place ${placeId}` });
const style = () => [...document.documentElement.children].filter((element) => element.tagName === 'STYLE');
const listeners = () => (chrome.storage.local.onChanged as unknown as { size: number }).size;

describe('hidingRule', () => {
  it('is empty when nothing is hidden', () => {
    expect(hidingRule([])).toBe('');
  });

  it('removes cards from view', () => {
    expect(hidingRule([20])).toMatch(/\{display:none!important\}$/);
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
    expect(hiddenBy(hidingRule([20, 30]))).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });

  it.each([
    ['its own class', '<div class="game-card Sponsored-tile" id="paid">', ''],
    ['its own test id', '<div class="game-card" data-testid="sponsored-game" id="paid">', ''],
    ['a native ad inside', '<div class="game-card" id="paid">', '<span class="game-card-native-ad"></span>'],
    ['a sponsored label inside', '<div class="game-card" id="paid">', '<span data-testid="SponsoredLabel"></span>'],
  ])('never hides a paid card, marked by %s', (_, open, inside) => {
    page(`${open}${link(20)}${inside}</div>`);
    expect(hiddenBy(hidingRule([20]))).toEqual([]);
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
    expect(style()[0]?.textContent).toBe(hidingRule([20]));
    expect(document.body.innerHTML).toBe(before);
    expect(hiddenBy(style()[0]?.textContent ?? '')).toContain('card-20');
    expect(hiddenBy(style()[0]?.textContent ?? '')).not.toContain('card-30');
  });

  it('follows what another tab hides and shows again', async () => {
    const { errors } = await run('hiddenExperiences', HOME);
    await vi.waitFor(() => expect(style()).toHaveLength(1));
    expect(style()[0]?.textContent).toBe('');
    await saveElsewhere({ hidden: [entry(20), entry(30)] });
    expect(style()[0]?.textContent).toBe(hidingRule([20, 30]));
    await saveElsewhere({ hidden: [] });
    expect(style()[0]?.textContent).toBe('');
    expect(errors).toEqual([]);
  });

  it('keeps the good entries of a damaged list', async () => {
    await saveElsewhere({ hidden: [{ placeId: 'x' }, entry(20), null] });
    await run('hiddenExperiences', HOME);
    await vi.waitFor(() => expect(style()[0]?.textContent).toBe(hidingRule([20])));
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
    await vi.waitFor(() => expect($('style').textContent).toBe(hidingRule([20])));
  });
});
