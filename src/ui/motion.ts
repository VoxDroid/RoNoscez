const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Takes something away, after it had its moment to fade. */
export function leave(node: Element): void {
  node.classList.add('rn-leaving');
  gone(node);
}

/** Removes a node once nothing about it moves any more. */
export function gone(node: Element): void {
  const moving = node.getAnimations();
  if (moving.length === 0) node.remove();
  else void Promise.allSettled(moving.map((animation) => animation.finished)).then(() => node.remove());
}

/** The time and the curve that the style sheet uses for the menu, so that both edges move as one. */
const SLIDE = { duration: 260, easing: 'cubic-bezier(0.2, 0, 0, 1)' };
const sliding = new WeakMap<Element, Animation>();

/**
 * Changes the layout and lets the parts slide from where they were to where
 * they are now. The page is laid out once; after that only finished pictures
 * move, which the graphics card does by itself. A change in the middle of
 * another one goes on from where the parts are at that moment.
 */
export function slide(parts: Iterable<Element>, change: () => void): void {
  const from = calm() ? [] : [...parts].map((part) => [part, part.getBoundingClientRect().left] as const);
  change();
  for (const [part] of from) sliding.get(part)?.cancel();
  const by = from.map(([part, left]) => [part, left - part.getBoundingClientRect().left] as const);
  for (const [part, distance] of by) {
    if (distance !== 0) sliding.set(part, part.animate([{ translate: `${distance}px` }, { translate: '0px' }], SLIDE));
  }
}
