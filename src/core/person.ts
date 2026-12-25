/** Whom a card of Roblox is about, or 0. */
function personIn(card: Element): number {
  const link = card.querySelector('a[href*="/users/"]')?.getAttribute('href') ?? '';
  return Number(/\/users\/(\d+)\//.exec(link)?.[1] ?? card.id) || 0;
}

/**
 * Roblox keeps its cards when you go to the next page of a list, and puts other
 * people in them. This calls `show` for each person that a card is about. The
 * signal ends when the card moves on, so that nothing is said of the wrong one,
 * and when it has left the page.
 */
export function followPerson(card: Element, signal: AbortSignal, show: (id: number, signal: AbortSignal) => void): void {
  let person = 0;
  let turn = new AbortController();
  const look = () => {
    const now = personIn(card);
    if (now === person) return;
    person = now;
    turn.abort();
    turn = new AbortController();
    if (now) show(now, AbortSignal.any([signal, turn.signal]));
  };
  const observer = new MutationObserver(look);
  observer.observe(card, { attributes: true, attributeFilter: ['id', 'href'], childList: true, subtree: true });
  signal.addEventListener('abort', () => observer.disconnect());
  look();
}
