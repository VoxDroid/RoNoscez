import { type Child, h } from '../core/dom.ts';
import { onCard } from './hover.ts';
import { leave } from './motion.ts';
import { putNear } from './overlays.ts';

/** Long enough to skip what the pointer only passes over. */
export const PAUSE = 450;

interface PeekCard {
  link: HTMLAnchorElement;
  /** Something of Roblox that opens its own menu below. The window goes above it. */
  tile?: Element | undefined;
}

interface PeekOptions<C> {
  find: (target: EventTarget | null) => C | null;
  /** What to show about it, or null for nothing. */
  draw: (card: C) => Promise<Child>;
}

/** A small window next to a link, with more about where it leads. */
export function peek<C extends PeekCard>({ find, draw }: PeekOptions<C>, signal: AbortSignal): void {
  let timer = 0;
  let window: HTMLElement | null = null;
  let turn = 0;
  let described: Element | null = null;
  let card: C;

  const close = () => {
    turn++;
    clearTimeout(timer);
    if (window) leave(window);
    window = null;
    described?.removeAttribute('aria-describedby');
    described = null;
  };
  const line = () => {
    if (window) putNear(window, card.tile ?? card.link, 8, card.tile !== undefined);
  };
  const enter = (next: C) => {
    card = next;
    const { link } = next;
    const mine = ++turn;
    const open = async () => {
      const content = await draw(next);
      if (!content || mine !== turn) return;
      window = h('div', { class: 'rn rn-peek', role: 'tooltip', id: 'rn-peek', popover: 'manual' }, content);
      document.body.append(window);
      // Above everything, also above a dialog that is open.
      window.showPopover();
      line();
      if (!link.hasAttribute('aria-describedby')) {
        link.setAttribute('aria-describedby', 'rn-peek');
        described = link;
      }
    };
    // A preview that cannot load is simply not shown.
    timer = setTimeout(() => void open().catch(() => undefined), PAUSE) as unknown as number;
  };
  onCard({ find, enter, leave: close, moved: line, inside: () => false }, signal);
  document.addEventListener('keydown', (event) => event.key === 'Escape' && close(), { signal });
}
