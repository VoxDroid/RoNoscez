import type { Api } from '../../api/index.ts';
import { h } from '../../core/dom.ts';
import { hideMaker, learnPlaces, type Unwanted, unhideMaker, unwanted } from '../../core/hiding.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import type { Vault } from '../../core/vault.ts';
import { toast } from '../../ui/overlays.ts';
import { PAID } from './card.ts';

const CARDS = '.game-card, .game-tile, .grid-tile, .hover-game-tile, [data-testid="wide-game-tile"], [data-testid="game-tile"]';
/** Where a card has the whole name of its experience. */
const NAMES = ['.game-card-name', '.game-name-title', '[data-testid="game-tile-game-title"]', 'a[href*="/games/"]'];
/** Creators make new ones now and then. */
const DAY = 24 * 60 * 60_000;

/**
 * Hides cards with a style rule instead of touching them. Roblox reuses card
 * elements while scrolling, and a rule keeps being right when it does. Paid
 * places stay visible, because Roblox's rules forbid hiding them.
 */
export function hidingRule({ places, words }: Unwanted): string {
  if (places.length + words.length === 0) return '';
  // Communities link to them without a name.
  const links = places.map((id) => `a:is([href*="/games/${id}/"],[href*="/games/${id}?"],[href$="/games/${id}"])`);
  // What somebody typed is text, and can never end the rule.
  const names = words.map((word) => `:is(${NAMES.join(',')})[title*="${CSS.escape(word)}" i]`);
  // Cards are nested, so the mark can be on, inside or around the part that matches, or next to it.
  const paid = `:is(${PAID}),:is(${PAID}) *,:has(${PAID}),:is(${CARDS}):has(${PAID}) *`;
  return `:is(${CARDS}):has(:is(${[...links, ...names].join(',')})):not(${paid}){display:none!important}`;
}

type Creator = { id: number; type: 'User' | 'Group'; name: string };

/** After hiding one experience: hide the rest of its creator too. */
export const offerMaker = (api: Api, vault: Vault, maker: Creator) => ({
  label: t('hideMaker', maker.name),
  onClick: () =>
    void hideMaker(api, vault, maker).then(
      () => toast(t('makerHidden', maker.name), 'eyeOff', () => void unhideMaker(vault, maker)),
      () => toast(t('error_server'), 'warning'),
    ),
});

export const hiddenExperiences: Run<'hiddenExperiences'> = async ({ api, vault, signal, place }) => {
  const style = h('style');
  const draw = (now: Unwanted) => {
    style.textContent = hidingRule(now);
  };
  draw(await unwanted(vault, true, signal, draw));
  if (signal.aborted) return;
  place(style, 'append', document.documentElement);
  const { makers } = await vault.rules.get();
  for (const maker of makers.filter(({ at }) => Math.abs(Date.now() - at) >= DAY)) {
    const places = await api.experiences.madeBy(maker, signal).catch(() => null);
    // When Roblox does not answer, what is known stays.
    if (places) await learnPlaces(vault, maker, places);
  }
};
