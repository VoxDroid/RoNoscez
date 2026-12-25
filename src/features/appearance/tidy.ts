import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import { markRoot } from '../../core/root.ts';
import { matchPage, onNavigate, pathOf } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { LONGEST_NAME } from '../../core/vault.ts';
import { toggle } from '../../ui/controls.ts';
import { openDialog } from '../../ui/overlays.ts';
import { isPaid, PAID } from '../home/card.ts';
import { gearEntry } from './link.ts';

const TITLES = 'h1, h2, h3';
/** Saved under this name instead of a kind of page, because it is on all of them. */
const EVERYWHERE = 'everywhere';
/** What there is on many pages. The style sheet knows where, so it is out of sight before anybody sees it. */
const ALWAYS = ['footer', 'recommended'] as const;
/** What the second one is about. On a page it is not offered once more. */
const RECOMMENDED = '#item-list-container-recommendations, #item-recommendations-container';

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
  const titles = [...content.querySelectorAll<HTMLElement>(TITLES)].filter(own);
  // The first big title is the one of the page. Roblox has more of them, for parts such as "Recommendations".
  const main = titles.find((title) => title.localName === 'h1');
  for (const title of titles) {
    if (title === main || title.closest(RECOMMENDED)) continue;
    const name = String(title.textContent)
      .trim()
      .replace(/\s*\([\d.,+]+\)$/, '')
      .slice(0, LONGEST_NAME);
    let part: HTMLElement = title;
    const alone = (around: Element) => titles.filter((other) => around.contains(other)).length === 1;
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
  const markAlways = markRoot('data-rn-tidy', () => hidden(EVERYWHERE).join(' ') || null, signal);

  const apply = () => {
    for (const part of touched) part.classList.remove('rn-tidied');
    touched = [];
    markAlways();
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
    /** A switch for one part. Its line says what is so now, because "on" could mean either. */
    const line = (at: string, name: string, label: string) => {
      const now = h('p');
      const say = (on: boolean) => {
        now.textContent = t(on ? 'partShown' : 'partHidden');
      };
      say(!hidden(at).includes(name));
      return h(
        'li',
        { class: 'rn-row' },
        h('div', { class: 'rn-row-text' }, h('strong', {}, label), now),
        toggle(t('showRow', label), !hidden(at).includes(name), (on) => {
          change(at, name, on);
          say(on);
        }),
      );
    };
    openDialog(
      t('tidyPage'),
      [
        h('h3', { class: 'rn-group-title' }, t('onEveryPage')),
        h(
          'ul',
          { class: 'rn-rows' },
          ALWAYS.map((name) => line(EVERYWHERE, name, t(`tidy_${name}`))),
        ),
        h('h3', { class: 'rn-group-title' }, t('onPagesLikeThis')),
        where === 'home'
          ? h('p', { class: 'rn-lead' }, t('tidyHome'))
          : names.length > 0
            ? h(
                'ul',
                { class: 'rn-rows' },
                names.map((name) => line(where, name, name)),
              )
            : h('p', { class: 'rn-lead' }, t('tidyNothing')),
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
