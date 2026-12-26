import type { Where } from '../../core/watch.ts';
import { stack } from '../../ui/stack.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

/** Below your friends, and above the rows of Roblox. */
export const HOME_ANCHOR = '.friend-carousel-container';

const ORDER = { friends: 1, prices: 2, updates: 3 } as const;

export const homePanel = (place: Place, anchor: Element, name: keyof typeof ORDER, root: HTMLElement) => {
  // Saved under this name, because the title is another one in every language.
  root.dataset['rnRow'] = `rn:${name}`;
  return stack(place, 'after', anchor, 'rn-home-panels', ORDER[name], root);
};
