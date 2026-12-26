import { CATALOG, type FeatureId, SECTIONS, type Section } from '../src/catalog.ts';
import { sideways } from '../src/core/dom.ts';
import { sketch } from '../src/options/sketch.ts';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const one = <E extends Element = HTMLElement>(selector: string, from: ParentNode = document) => from.querySelector(selector) as E;

/** The pupil between a slit, at 0, and the n of the name, at 1. */
function pupil(open: number): string {
  const outer = 7 + 19 * open;
  const inner = Math.max(0, ((outer - 14) * 10) / 12);
  const top = 47 + ((outer - 7) * 15) / 19;
  return `M${64 - outer} 90V${top}a${outer} ${outer} 0 0 1 ${2 * outer} 0V90H${64 + inner}V${top}a${inner} ${inner} 0 0 0 ${-2 * inner} 0V90Z`;
}

/** Opens and shuts an eye. The ball is a matter of the style sheet, but no style can bend the pupil in every browser. */
function lids(root: Element) {
  const path = one<SVGPathElement>('.pupil', root);
  let at = root.classList.contains('shut-eye') ? 0 : 1;
  let frame = 0;
  return (open: boolean) => {
    root.classList.toggle('shut-eye', !open);
    cancelAnimationFrame(frame);
    const from = at;
    const to = open ? 1 : 0;
    const start = performance.now();
    const step = (now: number) => {
      // As everything here: fast at first, and slow at the end.
      const part = calm.matches ? 1 : Math.min(1, Math.max(0, now - start) / 260);
      at = from + (to - from) * (1 - (1 - part) ** 3);
      path.setAttribute('d', pupil(at));
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
}

/** The first thing to see: a page of Roblox as it is, and what appears on it once the eye is open. */
function hero(): void {
  const demo = one('#demo');
  const button = one<HTMLButtonElement>('.switch', demo);
  const caption = one('.caption', demo);
  const [title, about] = [one('strong', caption), one('span', caption)];
  const look = lids(button);
  const drawing = sketch({ on: () => true, over: () => undefined, press: () => undefined });
  one('.page', demo).replaceWith(drawing.root);
  drawing.root.classList.add('page');
  button.hidden = false;
  caption.hidden = false;

  /** Each time the eye opens, it looks at another part of the site. */
  let at = 0;
  const draw = () => {
    const section = SECTIONS[at] as Section;
    drawing.show(section);
    for (const [index, part] of [...demo.querySelectorAll<SVGElement>('.part')].entries())
      part.style.setProperty('--turn', String(Math.min(index, 9)));
    title.textContent = one(`#${section} h3`).textContent;
    about.textContent = one(`#${section} .about`).textContent;
    // The parts are drawn first, so that there is something to move.
    void demo.offsetWidth;
  };
  let open = false;
  let opened = false;
  const set = (now: boolean) => {
    if (now && opened) {
      at = (at + 1) % SECTIONS.length;
      draw();
    }
    opened ||= now;
    open = now;
    demo.classList.toggle('open', now);
    button.setAttribute('aria-pressed', String(now));
    look(now);
  };
  draw();

  /** It blinks by itself until somebody takes over, and only while it is seen. */
  let seen = false;
  let byHand = false;
  let timer = 0;
  const blink = () => {
    clearTimeout(timer);
    if (byHand || calm.matches) return;
    timer = window.setTimeout(
      () => {
        // While the keyboard is on it, a screen reader would say each change.
        if (seen && document.visibilityState === 'visible' && !button.matches(':focus-visible')) set(!open);
        blink();
      },
      open ? 5200 : 900,
    );
  };
  button.addEventListener('click', () => {
    byHand = true;
    clearTimeout(timer);
    set(!open);
  });
  // The first time it opens is what this page is about, so it waits until somebody can see it.
  new IntersectionObserver(
    (entries) => {
      seen = entries.at(-1)?.isIntersecting ?? true;
    },
    { threshold: 0.6 },
  ).observe(button);
  const settle = () => {
    // Without motion, there is nothing to wait for.
    if (calm.matches && !open && !byHand) set(true);
    blink();
  };
  calm.addEventListener('change', settle);
  settle();

  // It follows the pointer a little, as eyes do.
  addEventListener('pointermove', ({ clientX, clientY, pointerType }) => {
    if (pointerType === 'touch' || calm.matches) return;
    const { x, y, width, height } = button.getBoundingClientRect();
    const [dx, dy] = [clientX - x - width / 2, clientY - y - height / 2];
    const far = Math.hypot(dx, dy) || 1;
    const reach = Math.min(6, far / 40);
    button.style.setProperty('--look', `${((dx / far) * reach).toFixed(1)}px ${((dy / far) * reach).toFixed(1)}px`);
  });
}

/** The features of one part of Roblox at a time, next to a drawing that shows where each of them is. */
function explorer(): void {
  const root = one('#features');
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  const rowOf = (id: FeatureId) => one(`[data-feature="${id}"]`, one('.cards', root));
  const point = (id: FeatureId | null) => {
    drawing.point(id);
    for (const row of root.querySelectorAll('.feature')) row.classList.toggle('pointed', row === (id && rowOf(id)));
  };
  /** What was pressed stays marked while the list moves under the pointer, until somebody moves it again. */
  let held = false;
  const over = (id: FeatureId | null) => {
    if (!held) point(id);
  };
  addEventListener('pointermove', () => {
    held = false;
  });
  const drawing = sketch({
    on: (id) => CATALOG[id].on,
    over,
    press: (id) => {
      point(id);
      held = true;
      rowOf(id).scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    },
  });
  one('.page', root).replaceWith(drawing.root);
  drawing.root.classList.add('page');

  const panelOf = (tab: HTMLElement) => one(`#${tab.dataset['section']}`);
  const choose = (section: Section) => {
    for (const tab of tabs) {
      const mine = tab.dataset['section'] === section;
      tab.setAttribute('aria-selected', String(mine));
      tab.tabIndex = mine ? 0 : -1;
      // A browser that can look into what is hidden finds a word there too, and says so below.
      if (mine) panelOf(tab).hidden = false;
      else panelOf(tab).setAttribute('hidden', 'until-found');
      // Hidden like that, a screen reader would still list it, and empty.
      panelOf(tab).setAttribute('aria-hidden', String(!mine));
      if (!mine) panelOf(tab).removeAttribute('tabindex');
    }
    drawing.show(section);
  };
  for (const [index, tab] of tabs.entries()) {
    const section = tab.dataset['section'] as Section;
    tab.addEventListener('click', () => {
      choose(section);
      // So that it is still there after a reload, and can be passed on.
      history.replaceState(null, '', `#${section}`);
    });
    tab.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const step = sideways(event);
      const to = step ? index + step : { Home: 0, End: -1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const other = tabs[(to + tabs.length) % tabs.length] as HTMLButtonElement;
      other.focus();
      other.click();
    });
    // The next stop of the keyboard is the list. Not from the start, or an address with a # would draw a frame around it.
    tab.addEventListener('focus', () => {
      panelOf(tab).tabIndex = 0;
    });
    panelOf(tab).addEventListener('beforematch', () => choose(section));
  }
  for (const row of root.querySelectorAll<HTMLElement>('.feature')) {
    row.addEventListener('pointerenter', () => over(row.dataset['feature'] as FeatureId));
    row.addEventListener('pointerleave', () => over(null));
  }
  one('.tabs', root).hidden = false;
  const asked = () => SECTIONS.find((section) => location.hash === `#${section}`);
  choose(asked() ?? 'experiences');
  addEventListener('hashchange', () => {
    const section = asked();
    if (!section) return;
    choose(section);
    one(`#${section}`).scrollIntoView();
  });
}

/** The other pictures come once somebody is near, so that choosing one shows no empty frame. */
function pictures(): void {
  const show = one('.show');
  new IntersectionObserver(
    (entries, observer) => {
      if (!entries.at(-1)?.isIntersecting) return;
      for (const picture of show.querySelectorAll('img')) picture.loading = 'eager';
      observer.disconnect();
    },
    { rootMargin: '200px' },
  ).observe(show);
}

/** The last eye opens when somebody gets there. */
function watcher(): void {
  const eye = one('.watcher');
  const look = lids(eye);
  if (calm.matches) return;
  look(false);
  new IntersectionObserver((entries) => look(entries.at(-1)?.isIntersecting ?? true), { threshold: 0.4 }).observe(eye);
  const speed = one('.speed');
  speed.classList.add('empty');
  new IntersectionObserver((entries, observer) => {
    if (!entries.at(-1)?.isIntersecting) return;
    speed.classList.remove('empty');
    observer.disconnect();
  }).observe(speed);
}

explorer();
hero();
pictures();
watcher();
