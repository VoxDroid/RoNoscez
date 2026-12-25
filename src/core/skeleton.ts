/**
 * Roblox builds its pages in two ways. The older one has #content and
 * #footer-container. The newer one, of the avatar editor, messages and gift
 * cards among others, has neither: only #container-main is in both.
 */

/** What is around the content of a page, whichever way it is built. The menu and the links at the bottom are outside of it. */
export const CONTENT = ':is(#content, #container-main:not(.container-main))';

/** What moves when the links at the bottom do. In the newer way they have no name, only their place outside of the content. */
export const footerParts = (): Element[] => [
  ...document.querySelectorAll('#footer-container > *'),
  ...[...document.querySelectorAll('body > div footer > nav')].map((links) => links.parentElement as Element),
];
