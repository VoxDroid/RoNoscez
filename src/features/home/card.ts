export interface Card {
  link: HTMLAnchorElement;
  placeId: number;
  name: string;
  /** The picture, which is what floating buttons line up with. */
  thumb: Element;
}

/** The experience card around an element, or null when there is none. */
export function cardAt(target: EventTarget | null): Card | null {
  if (!(target instanceof Element)) return null;
  const link = target.closest<HTMLAnchorElement>('a[href*="/games/"]');
  const placeId = Number(link?.pathname.match(/\/games\/(\d+)(?:\/|$)/)?.[1]);
  const thumb = link?.querySelector('.game-card-thumb-container, .thumbnail-2d-container, img');
  if (!link || !thumb || !Number.isSafeInteger(placeId) || placeId <= 0) return null;
  const name = (link.querySelector('.game-card-name, .game-name-title')?.textContent ?? link.title).trim();
  return { link, placeId, name, thumb };
}

/**
 * Follows the pointer and the keyboard from card to card with a handful of
 * listeners on the document, however many cards there are.
 */
export function onCard(
  enter: (card: Card) => void,
  leave: () => void,
  inside: (node: Node) => boolean,
  signal: AbortSignal,
): void {
  let current: HTMLAnchorElement | null = null;
  const end = () => {
    if (current) leave();
    current = null;
  };
  const move = (event: Event) => {
    if (event.target instanceof Node && inside(event.target)) return;
    const card = cardAt(event.target);
    if (card?.link === current) return;
    end();
    if (!card) return;
    current = card.link;
    enter(card);
  };
  document.addEventListener('pointerover', move, { signal, passive: true });
  document.addEventListener('focusin', move, { signal });
  addEventListener('scroll', end, { signal, passive: true, capture: true });
  signal.addEventListener('abort', end);
}
