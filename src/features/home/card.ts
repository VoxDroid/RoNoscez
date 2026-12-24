import { LONGEST_NAME } from '../../core/vault.ts';

/** Paid places, as Roblox marks them. */
export const PAID = '[class*="sponsored" i], [data-testid*="sponsored" i], [class*="native-ad" i]';

export interface Card {
  link: HTMLAnchorElement;
  placeId: number;
  name: string;
  /** The picture, which is what floating buttons line up with. */
  thumb: Element;
}

/** Whether somebody paid for this card. Roblox's rules do not let an extension hide those. */
export const isPaid = (link: Element): boolean => link.closest(PAID) !== null || link.querySelector(PAID) !== null;

/** The experience card around an element, or null when there is none. */
export function cardAt(target: EventTarget | null): Card | null {
  if (!(target instanceof Element)) return null;
  const link = target.closest<HTMLAnchorElement>('a[href*="/games/"]');
  const placeId = Number(link?.pathname.match(/\/games\/(\d+)(?:\/|$)/)?.[1]);
  const thumb = link?.querySelector('.game-card-thumb-container, .thumbnail-2d-container, img');
  if (!link || !thumb || !Number.isSafeInteger(placeId) || placeId <= 0) return null;
  const name = (link.querySelector('.game-card-name, .game-name-title')?.textContent ?? link.title).trim().slice(0, LONGEST_NAME);
  return { link, placeId, name, thumb };
}

export interface CardListener {
  enter: (card: Card) => void;
  leave: () => void;
  /** The card is somewhere else on the screen now. */
  moved: () => void;
  /** Whether this belongs to what was added for the card. */
  inside: (node: Node | null) => boolean;
}

/**
 * Follows the pointer and the keyboard from card to card with a handful of
 * listeners on the document, however many cards there are.
 */
export function onCard({ enter, leave, moved, inside }: CardListener, signal: AbortSignal): void {
  let current: HTMLAnchorElement | null = null;
  const end = () => {
    if (current) leave();
    current = null;
  };
  /** Whether somebody is at the card with the keyboard. */
  const held = () => current !== null && (current.matches(':focus-visible') || inside(document.activeElement));
  const move = (event: Event) => {
    if (!event.isTrusted) return;
    if (event.target instanceof Node && inside(event.target)) return;
    if (event.type === 'pointerover' && held()) {
      // A page that scrolls under a resting mouse looks like a mouse that moves. Wait for a real one.
      document.addEventListener('pointermove', move, { signal, passive: true, once: true });
      return;
    }
    const card = cardAt(event.target);
    if (card?.link === current) return;
    end();
    if (!card) return;
    current = card.link;
    enter(card);
  };
  document.addEventListener('pointerover', move, { signal, passive: true });
  document.addEventListener('focusin', move, { signal });
  addEventListener(
    'scroll',
    (event) => {
      // Only when the card itself moves. Roblox has carousels that scroll by themselves.
      if (!current || !(event.target as Node).contains(current)) return;
      // The browser scrolls to a card that gets the focus. What came with it has to follow.
      if (held()) moved();
      else end();
    },
    { signal, passive: true, capture: true },
  );
  signal.addEventListener('abort', end);
}
