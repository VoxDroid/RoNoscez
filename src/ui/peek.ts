import { type Child, fill, h } from '../core/dom.ts';
import { CONTENT } from '../core/skeleton.ts';
import { onCard } from './hover.ts';
import { leave } from './motion.ts';
import { putNear } from './overlays.ts';

/** After this long it is worth asking. The pointer passes over most things faster. */
export const ASK = 60;
/** After this long it shows. By then most answers are there. */
export const PAUSE = 180;
/** Whoever comes from another window this shortly before does not wait again. */
const NEAR = 400;

interface PeekCard {
  link: HTMLAnchorElement;
  /** Something of Roblox that opens its own menu below. The window goes above it. */
  tile?: Element | undefined;
  /**
   * The line that the link is in, where what is under it matters more than the window, such as the Play button under
   * the creator of a page. The window goes above the line or beside it.
   */
  aside?: Element | undefined;
}

/** Says what goes into the window, and after that, without anything, that it changed. */
export type Show = (content?: Child) => void;

interface PeekOptions<C> {
  find: (target: EventTarget | null) => C | null;
  /** Shows something about it, as soon as there is something. The window goes when this fails. */
  draw: (card: C, show: Show) => Promise<unknown>;
  /** Whether there are buttons in it, so that the pointer and the keyboard have to get there. */
  reach?: boolean;
}

/** The link around something, when it leads to a page whose address has an id in this place. */
export const linkTo =
  (path: RegExp) =>
  (target: EventTarget | null): { link: HTMLAnchorElement; id: number } | null => {
    const link = target instanceof Element ? target.closest<HTMLAnchorElement>(`${CONTENT} a[href], .rn a[href]`) : null;
    const id = Number((link && path.exec(link.pathname))?.[1]);
    return link && Number.isSafeInteger(id) && id > 0 && !link.closest('.rn-peek') ? { link, id } : null;
  };

/** What a tile of Roblox already shows of the thing that it leads to, so that a window about it does not have to wait. */
export const onTile = (link: HTMLAnchorElement): { name: string; src: string | undefined } => ({
  name: link.title.trim(),
  src: [...link.querySelectorAll('img')].map(({ src }) => src).find((src) => /^https:\/\/\w+\.rbxcdn\.com\//.test(src)),
});

/** How long the pointer may be between the card and a window with buttons. */
const WAY = 220;
const BUTTONS = 'a[href], button:not(:disabled)';

/** A small window next to a link, with more about where it leads. */
export function peek<C extends PeekCard>({ find, draw, reach = false }: PeekOptions<C>, signal: AbortSignal): void {
  let timers: ReturnType<typeof setTimeout>[] = [];
  let window: HTMLElement | null = null;
  let closed = Number.NEGATIVE_INFINITY;
  let turn = 0;
  let described: Element | null = null;
  let card: C;

  const close = () => {
    turn++;
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    if (window) {
      leave(window);
      closed = Date.now();
    }
    window = null;
    described?.removeAttribute('aria-describedby');
    described = null;
  };
  const line = () => {
    if (window) putNear(window, card.aside ?? card.tile ?? card.link, 8, card.tile !== undefined, card.aside !== undefined);
  };
  const open = (content: Child, next: boolean) => {
    const { link } = card;
    // From card to card there is one window, and not one that comes while another one goes.
    for (const last of document.querySelectorAll('.rn-peek')) last.remove();
    const what = reach ? { role: 'group', class: 'rn rn-peek rn-reach' } : { role: 'tooltip', class: 'rn rn-peek' };
    window = h('div', { ...what, id: 'rn-peek', popover: 'manual' }, content);
    window.classList.toggle('rn-still', next);
    document.body.append(window);
    // Above everything, also above a dialog that is open.
    window.showPopover();
    if (!link.hasAttribute('aria-describedby')) {
      link.setAttribute('aria-describedby', 'rn-peek');
      described = link;
    }
  };
  /** What tells a button or a link from the others, also after it was made again. */
  const nameOf = (button: Element) => button.getAttribute('href') ?? button.textContent;
  /** New content for a window that is there, without losing the keyboard's place in it. */
  const redraw = (box: HTMLElement, content: Child) => {
    const held = document.activeElement as Element;
    const had = box.contains(held);
    fill(box, content);
    if (!had) return;
    const same = [...box.querySelectorAll<HTMLElement>(BUTTONS)].find((button) => nameOf(button) === nameOf(held));
    (same ?? card.link).focus();
  };
  const enter = (next: C) => {
    card = next;
    const mine = ++turn;
    const near = Date.now() - closed <= NEAR;
    let early = !near;
    let content: Child = null;
    const show: Show = (changed) => {
      if (mine !== turn) return;
      content = changed ?? content;
      if (early || !content) return;
      if (!window) open(content, near);
      else if (changed) redraw(window, changed);
      line();
    };
    timers = [
      setTimeout(() => {
        // What cannot load is simply not shown.
        draw(next, show).catch(() => mine === turn && close());
      }, ASK),
      setTimeout(() => {
        early = false;
        show();
      }, PAUSE),
    ];
  };
  const inside = (node: Node | null) => reach && window?.contains(node) === true;
  onCard({ find, enter, leave: close, moved: line, inside, linger: reach ? WAY : 0 }, signal);
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        // Also before there is anything to see: then it does not come.
        if (inside(document.activeElement)) card.link.focus();
        close();
        return;
      }
      // The window is at the end of the page, so Tab has to be led there and back.
      if (event.key !== 'Tab' || !reach || !window) return;
      const buttons = [...window.querySelectorAll<HTMLElement>(BUTTONS)];
      const at = buttons.indexOf(document.activeElement as HTMLElement);
      const next =
        at < 0
          ? event.target === card.link && !event.shiftKey
            ? buttons[0]
            : undefined
          : buttons[at + (event.shiftKey ? -1 : 1)];
      if (next) next.focus();
      else if (at >= 0) card.link.focus();
      // After the last one, the page goes on after the card.
      if (next || (at >= 0 && event.shiftKey)) event.preventDefault();
    },
    { signal },
  );
}
