import { type Child, h } from '../core/dom.ts';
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
}

/** Says what goes into the window, and after that, without anything, that it changed. */
export type Show = (content?: Child) => void;

interface PeekOptions<C> {
  find: (target: EventTarget | null) => C | null;
  /** Shows something about it, as soon as there is something. The window goes when this fails. */
  draw: (card: C, show: Show) => Promise<unknown>;
}

/** A small window next to a link, with more about where it leads. */
export function peek<C extends PeekCard>({ find, draw }: PeekOptions<C>, signal: AbortSignal): void {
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
    if (window) putNear(window, card.tile ?? card.link, 8, card.tile !== undefined);
  };
  const open = (content: Child) => {
    const { link } = card;
    window = h('div', { class: 'rn rn-peek', role: 'tooltip', id: 'rn-peek', popover: 'manual' }, content);
    document.body.append(window);
    // Above everything, also above a dialog that is open.
    window.showPopover();
    if (!link.hasAttribute('aria-describedby')) {
      link.setAttribute('aria-describedby', 'rn-peek');
      described = link;
    }
  };
  const enter = (next: C) => {
    card = next;
    const mine = ++turn;
    let early = Date.now() - closed > NEAR;
    let content: Child = null;
    const show: Show = (changed) => {
      if (mine !== turn) return;
      content = changed ?? content;
      if (early || !content) return;
      if (!window) open(content);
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
  onCard({ find, enter, leave: close, moved: line, inside: () => false }, signal);
  document.addEventListener('keydown', (event) => event.key === 'Escape' && close(), { signal });
}
