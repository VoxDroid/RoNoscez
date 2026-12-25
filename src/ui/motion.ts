const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Takes something away, after it had its moment to fade. `remove` is for what has to be let go of in another way. */
export function leave(node: Element, remove = () => node.remove()): void {
  node.classList.add('rn-leaving');
  gone(node, remove);
}

/** Removes a node once nothing about it moves any more. */
export function gone(node: Element, remove = () => node.remove()): void {
  const moving = node.getAnimations();
  if (moving.length === 0) remove();
  else void Promise.allSettled(moving.map((animation) => animation.finished)).then(remove);
}

/** The time and the curve that the style sheet uses for the menu, so that both edges move as one. */
const SLIDE = { duration: 260, easing: 'cubic-bezier(0.2, 0, 0, 1)' };
const sliding = new WeakMap<Element, Animation>();

/**
 * Changes the layout and lets the parts slide from where they were to where
 * they are now. The page is laid out once; after that only finished pictures
 * move, which the graphics card does by itself. A change in the middle of
 * another one goes on from where the parts are at that moment. Parts move from
 * side to side, and with `down` also up and down.
 */
export function slide(parts: Iterable<Element>, change: () => void, down = false): void {
  const at = (part: Element) => {
    const { left, top } = part.getBoundingClientRect();
    return [left, down ? top : 0] as const;
  };
  const from = calm() ? [] : [...parts].map((part) => [part, at(part)] as const);
  change();
  for (const [part] of from) sliding.get(part)?.cancel();
  const by = from.map(([part, [left, top]]) => {
    const [x, y] = at(part);
    return [part, left - x, top - y] as const;
  });
  for (const [part, x, y] of by) {
    if ((x !== 0 || y !== 0) && part.isConnected)
      sliding.set(part, part.animate([{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }], SLIDE));
  }
}
