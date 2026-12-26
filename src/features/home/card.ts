import { LONGEST_NAME } from '../../core/vault.ts';

/** Paid places, as Roblox marks them. Some have no label, and only their address says so. */
export const PAID = '[class*="sponsored" i], [data-testid*="sponsored" i], [class*="native-ad" i], a[href*="isAd=true" i]';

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
  const thumb = link?.querySelector('.game-card-thumb-container, .thumbnail-2d-container, .rn-picture, img');
  // In the menu on the left, a picture of something that is going on leads to one too.
  if (!link || link.closest('.left-nav') || !thumb || !Number.isSafeInteger(placeId) || placeId <= 0) return null;
  // The title of a link can say more than the name, such as who is there.
  const written = link.querySelector('.game-card-name, .game-name-title, .rn-tile-name, .item-card-name');
  const name = (written?.textContent ?? link.title).trim().slice(0, LONGEST_NAME);
  return { link, placeId, name, thumb };
}
