import { h } from '../../core/dom.ts';
import type { Run } from '../../core/runtime.ts';
import { PAID } from './card.ts';

const CARDS = '.game-card, .game-tile, .grid-tile, .hover-game-tile, [data-testid="wide-game-tile"], [data-testid="game-tile"]';

/**
 * Hides cards with a style rule instead of touching them. Roblox reuses card
 * elements while scrolling, and a rule keeps being right when it does. Paid
 * places stay visible, because Roblox's rules forbid hiding them.
 */
export function hidingRule(placeIds: readonly number[]): string {
  if (placeIds.length === 0) return '';
  // Communities link to them without a name.
  const links = placeIds.map((id) => `a:is([href*="/games/${id}/"],[href*="/games/${id}?"],[href$="/games/${id}"])`).join(',');
  // Cards are nested, so the mark can be on, inside or around the part that matches, or next to it.
  const paid = `:is(${PAID}),:is(${PAID}) *,:has(${PAID}),:is(${CARDS}):has(${PAID}) *`;
  return `:is(${CARDS}):has(:is(${links})):not(${paid}){display:none!important}`;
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
