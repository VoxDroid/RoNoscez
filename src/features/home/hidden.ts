import { h } from '../../core/dom.ts';
import type { Run } from '../../core/runtime.ts';

const CARDS = '.game-card, .game-tile, .grid-tile, .hover-game-tile, [data-testid="wide-game-tile"], [data-testid="game-tile"]';

/**
 * Hides cards with a style rule instead of touching them. Roblox reuses card
 * elements while scrolling, and a rule keeps being right when it does.
 */
export function hidingRule(placeIds: readonly number[]): string {
  if (placeIds.length === 0) return '';
  const links = placeIds.map((id) => `a[href*="/games/${id}/"]`).join(',');
  return `:is(${CARDS}):has(:is(${links})){display:none!important}`;
}

export const hiddenExperiences: Run<'hiddenExperiences'> = async ({ vault, signal, place }) => {
  const style = h('style');
  const draw = (hidden: readonly { placeId: number }[]) => {
    style.textContent = hidingRule(hidden.map((entry) => entry.placeId));
  };
  draw(await vault.hidden.get());
  vault.hidden.onChange(draw, signal);
  place(style, 'append', document.documentElement);
};
