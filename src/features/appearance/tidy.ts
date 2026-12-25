import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import { markRoot } from '../../core/root.ts';
import { matchPage, onNavigate, pathOf } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { LONGEST_NAME } from '../../core/vault.ts';
import { toggle } from '../../ui/controls.ts';
import { empty } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { isPaid, PAID } from '../home/card.ts';
import { gearEntry } from './link.ts';

const TITLES = 'h2, h3';
/** Saved under this name instead of a kind of page, because it is on all of them. */
const EVERYWHERE = 'everywhere';
const FOOTER = 'footer';

/** What the parts of a page are saved under: they are the same on every page of a kind. */
export function placeName(address: string): string {
  const { kind } = matchPage(address);
  return kind === 'other' ? `other:${String(pathOf(address).split('/')[1])}` : kind;
}

const own = (title: Element) => !title.closest('.rn, li, a, dialog, [role=dialog]');

/**
 * The parts of a page that have a title, by that title: as much around it as has
 * no other title in it. The title of the page itself, and what somebody paid
 * for, are not among them.
 */
export function partsOf(content: Element): Map<string, HTMLElement> {
  const parts = new Map<string, HTMLElement>();
  for (const title of [...content.querySelectorAll<HTMLElement>(TITLES)].filter(own)) {
    const name = String(title.textContent)
      .trim()
      .replace(/\s*\([\d.,+]+\)$/, '')
      .slice(0, LONGEST_NAME);
    let part: HTMLElement = title;
    const alone = (around: Element) => [...around.querySelectorAll(`h1, ${TITLES}`)].filter(own).length === 1;
    while (part.parentElement && part.parentElement !== content && alone(part.parentElement)) part = part.parentElement;
    // Next to other things without anything around it, it is only a line of text.
    if (!name || part === title || parts.has(name) || isPaid(part) || /sponsored/i.test(name)) continue;
    parts.set(name, part);
  }
  return parts;
}

/** Leaves out the parts of Roblox's pages that somebody does not want to see. */
export const tidyPages: Run<'tidyPages'> = async (context) => {
  const { vault, signal, each } = context;
  let saved: Record<string, string[]> = {};
  let touched: HTMLElement[] = [];
  const hidden = (where: string) => saved[where] ?? [];
  const markFooter = markRoot('data-rn-no-footer', () => (hidden(EVERYWHERE).includes(FOOTER) ? '' : null), signal);

  const apply = () => {
    for (const part of touched) part.classList.remove('rn-tidied');
    touched = [];
    markFooter();
    const names = hidden(placeName(location.href));
    const content = document.querySelector('#content');
    if (names.length === 0 || !content) return;
    for (const [name, part] of partsOf(content)) {
      if (!names.includes(name)) continue;
      part.classList.add('rn-tidied');
      touched.push(part);
    }
  };
  let waiting = false;
  const soon = () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      if (!signal.aborted) apply();
    });
  };

  const open = () => {
    const where = placeName(location.href);
    const content = document.querySelector('#content');
    // Home has more to it: its rows also have an order.
    const seen = ([, part]: [string, HTMLElement]) =>
      part.classList.contains('rn-tidied') ||
      [...part.querySelectorAll(TITLES)].some((title) => title.getClientRects().length > 0);
    const names = where === 'home' || !content ? [] : [...partsOf(content)].filter(seen).map(([name]) => name);
    const change = (at: string, name: string, on: boolean) => {
      const others = hidden(at).filter((other) => other !== name);
      const next = { [at]: on ? others : [...others, name] };
      saved = { ...saved, ...next };
      apply();
      // Another tab may have changed another kind of page.
      void vault.tidy.update((all) => ({ ...all, ...next }));
    };
    const line = (at: string, name: string, label: string) =>
      h(
        'li',
        { class: 'rn-row' },
        h('div', { class: 'rn-row-text' }, h('strong', {}, label), at === EVERYWHERE && h('p', {}, t('onEveryPage'))),
        toggle(t('showRow', label), !hidden(at).includes(name), (on) => change(at, name, on)),
      );
    openDialog(
      t('tidyPage'),
      [
        h('p', { class: 'rn-lead' }, t(where === 'home' ? 'tidyHome' : 'tidyAbout')),
        h(
          'ul',
          { class: 'rn-rows' },
          names.map((name) => line(where, name, name)),
          line(EVERYWHERE, FOOTER, t('footer')),
        ),
        names.length === 0 && where !== 'home' && empty(t('tidyNothing')),
      ],
      signal,
    );
  };

  gearEntry(context, t('tidyPage'), open);
  each(`#content :is(${TITLES})`, soon);
  // What is paid for can arrive in a part that is already left out. Then that part has to come back.
  each(`#content :is(${PAID})`, soon);
  onNavigate(soon, signal);
  vault.tidy.onChange((next) => {
    saved = next;
    soon();
  }, signal);
  signal.addEventListener('abort', () => {
    for (const part of touched) part.classList.remove('rn-tidied');
  });
  // What was chosen in the meantime is newer.
  saved = { ...(await vault.tidy.get()), ...saved };
  if (!signal.aborted) apply();
};
