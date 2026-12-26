import type { Api } from '../../api/index.ts';
import { h } from '../../core/dom.ts';
import { claimMakers, hasWord, hideMaker, learnPlaces, type Unwanted, unhideMaker, unwanted } from '../../core/hiding.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import type { Vault } from '../../core/vault.ts';
import { toast } from '../../ui/overlays.ts';
import { PAID } from './card.ts';

// The places among somebody's favorites are cards of another kind. Private servers look alike, but are not places.
const CARDS =
  '.game-card, .game-tile, .grid-tile, .hover-game-tile, [data-testid="wide-game-tile"], [data-testid="game-tile"], .item-card.place-item';
/** Where a card has the link to its experience, or the whole name of it. */
const NAMES =
  'a[href*="/games/"], .game-card-name, .game-name-title, [data-testid="game-tile-game-title"], .place-item .item-card-name';
const MARK = 'data-rn-unwanted';

// Cards are nested, so what says that a card is paid for can be on, inside or around the part with the mark, or next to it.
const paid = `:is(${PAID}),:is(${PAID}) *,:has(${PAID}),:is(${CARDS}):has(${PAID}) *`;
/**
 * Hides the card around a mark. Paid places stay visible, because they have a
 * switch of their own.
 */
export const HIDING = `:is(${CARDS}):has([${MARK}]):not(${paid}){display:none!important}`;

/** Where Roblox lines cards up: rows, grids, carousels such as the recommendations, and those on profiles. */
const LISTS = '.hlist, .game-grid, .game-carousel, [class*="-carouselContainer"]';
/** The name in a card. A card is hidden when its link is marked, or else its name. */
const NAMED = '.game-card-name, .game-name-title, [data-testid="game-tile-game-title"], .item-card-name';

/**
 * A line in a list with nothing but hidden cards, so that its heading does not stand over an empty space for no reason.
 */
export const emptied = (text: string) =>
  `:is(${LISTS}):has(:is(${CARDS}) [${MARK}])` +
  // A name in a link, neither of them marked, is a card that stays. Events lead elsewhere than experiences.
  `:not(:has(a:not([${MARK}]) :is(${NAMED}):not([${MARK}]))):not(:has(${PAID}))::after` +
  `{content:${JSON.stringify(text)};display:block;clear:both;grid-column:1/-1;flex:1 0 100%;padding:8px 0;opacity:.7}`;

/** Whether this link or name belongs to an experience that somebody does not want to see. */
function isUnwanted(element: Element, places: ReadonlySet<number>, words: readonly string[]): boolean {
  const place = /\/games\/(\d+)(?:[/?#]|$)/.exec(element.getAttribute('href') ?? '');
  return (place !== null && places.has(Number(place[1]))) || hasWord(element.getAttribute('title') ?? '', words);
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

/**
 * Marks links and names, and lets one style rule hide the cards around them.
 * What is hidden is never written into the page, and the rule stays as small
 * as it is with thousands of experiences.
 */
export const hiddenExperiences: Run<'hiddenExperiences'> = async ({ api, vault, signal, each, place }) => {
  let places: ReadonlySet<number> = new Set();
  let words: readonly string[] = [];
  const look = (element: Element) => {
    const gone = isUnwanted(element, places, words);
    if (element.hasAttribute(MARK) !== gone) element.toggleAttribute(MARK, gone);
  };
  const lookAgain = (now: Unwanted) => {
    places = new Set(now.places);
    words = now.words;
    for (const element of document.querySelectorAll(NAMES)) look(element);
  };
  const now = await unwanted(vault, () => true, signal, lookAgain);
  if (signal.aborted) return;
  place(h('style', {}, HIDING + emptied(t('allHidden'))), 'append', document.documentElement);
  lookAgain(now);
  each(NAMES, look);
  // While somebody scrolls, Roblox gives the same card to another experience.
  const reused = new MutationObserver((changes) => {
    for (const { target } of changes) if ((target as Element).matches(NAMES)) look(target as Element);
  });
  reused.observe(document, { subtree: true, attributes: true, attributeFilter: ['href', 'title'] });
  signal.addEventListener('abort', () => {
    reused.disconnect();
    for (const element of document.querySelectorAll(`[${MARK}]`)) element.removeAttribute(MARK);
  });
  for (const maker of await claimMakers(vault)) {
    // When Roblox does not answer, what is known stays.
    const latest = await api.experiences.madeBy(maker, 1, signal).catch(() => []);
    if (latest.length > 0) await learnPlaces(vault, maker, latest);
  }
};
