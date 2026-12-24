export interface CardListener<C> {
  /** What an element belongs to, or null when that is nothing of interest. */
  find: (target: EventTarget | null) => C | null;
  enter: (card: C) => void;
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
export function onCard<C extends { link: HTMLAnchorElement }>(
  { find, enter, leave, moved, inside }: CardListener<C>,
  signal: AbortSignal,
): void {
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
    const card = find(event.target);
    if ((card?.link ?? null) === current) return;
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
