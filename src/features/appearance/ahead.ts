import { h } from '../../core/dom.ts';
import { pathOf } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { leave } from '../../ui/motion.ts';

/**
 * Pages that do something when they are opened, or that are not pages. They are
 * looked for anywhere in a link and in any spelling, because Roblox writes
 * /Login as well as /login, and can put a language in front of them.
 */
const NEVER = ['/logout', '/login', '/newlogin', '/games/start', '/download', '/account/', '/authentication/'];

/**
 * What tells the browser to fetch a page of Roblox while the pointer rests on a
 * link to it, or as soon as the button goes down. Only the page itself: its
 * scripts do not run, so for Roblox nobody was there yet.
 */
export const AHEAD = JSON.stringify({
  prefetch: [
    {
      where: {
        and: [
          { href_matches: '/*' },
          { not: { selector_matches: ['[target=_blank]', '[download]', ...NEVER.map((path) => `[href*="${path}" i]`)].join() } },
        ],
      },
      eagerness: 'moderate',
    },
  ],
});

const CARDS =
  '.game-card, .grid-item-container, .item-card, .item-card-container, .avatar-card, .base-tile, .friends-carousel-tile, .section-content-off, .item-cards-empty, [data-testid*="skeleton" i], [class*="shimmer" i]';
/** What Roblox puts there when there is no such page, or when something went wrong. */
const SORRY = '.request-error-page-content, #abuse-report-web-platform-web-app .error-message';
/** What there is to look at once a page of each shape is ready. A page of cards often has its title long before them. */
const CONTENT = {
  tiles: CARDS,
  detail: `h1, h2, ${CARDS}`,
  rows: `h1, h2, table, form, ${CARDS}`,
} as const;
/** Longer than this, and it is not on its way. */
export const PATIENCE = 8000;

type Shape = 'tiles' | 'detail' | 'rows';
const SHAPES: readonly [RegExp, Shape][] = [
  [/^\/(?:games|catalog|bundles|badges|game-pass)\/\d+|^\/(?:communities|groups)\/|^\/users\/\d+\/profile/i, 'detail'],
  [/^\/(?:home|charts|discover|catalog|my\/avatar)\b|^\/users\/(?:\d+\/)?(?:inventory|favorites|friends)/i, 'tiles'],
];
export const shapeOf = (path: string): Shape => SHAPES.find(([pattern]) => pattern.test(path))?.[1] ?? 'rows';

const COUNT: Record<Shape, number> = { tiles: 14, detail: 9, rows: 8 };

/** Makes going through Roblox feel quicker: pages are fetched ahead, and have a shape before they have content. */
export const headStart: Run<'headStart'> = async ({ options, signal, place, first }) => {
  if (options.fetch && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData)
    place(h('script', { type: 'speculationrules' }, AHEAD), 'append', document.head ?? document.documentElement);
  if (!options.shapes) return;
  const content = await first('#content');
  const shape = shapeOf(pathOf(location.href));
  const ready = `#content :is(${CONTENT[shape]}, ${SORRY})`;
  // On the way through the site by its own links, the page is there already.
  if (document.querySelector(ready)) return;
  const shapes = h(
    'div',
    { class: `rn rn-shapes rn-shapes-${shape}`, 'aria-hidden': 'true' },
    Array.from({ length: COUNT[shape] }, () => h('span')),
  );
  const remove = place(shapes, 'append', content);
  // Asking for this in the style sheet, with :has(), took the browser two seconds of every page.
  content.setAttribute('data-rn-shaped', '');
  const over = () => content.removeAttribute('data-rn-shaped');
  // What is in there so far can be high and empty. The shapes belong right below the title, or at the top.
  const title = content.querySelector('h1');
  const from = title?.offsetHeight ? title.getBoundingClientRect().bottom : content.getBoundingClientRect().top;
  shapes.style.marginTop = `${Math.min(0, from - shapes.getBoundingClientRect().top)}px`;
  // The title of the page itself takes the place of its shape.
  void first('#content h1').then(() => shapes.classList.add('rn-shapes-titled'));
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    over();
    leave(shapes, remove);
  };
  const timer = setTimeout(end, PATIENCE);
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    over();
  });
  await first(ready);
  end();
};
