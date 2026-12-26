import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import { markRoot } from '../../core/root.ts';
import { matchPage, onNavigate, pathOf } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { Settings } from '../../core/settings.ts';
import { CONTENT } from '../../core/skeleton.ts';
import { LONGEST_NAME } from '../../core/vault.ts';
import { saysSponsored } from '../../core/words.ts';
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
const RECOMMENDED =
  '#item-list-container-recommendations, #item-recommendations-container, .recommendations-container, #about .games-detail.container-list';

/** What the parts of a page are saved under: they are the same on every page of a kind. */
export function placeName(address: string): string {
  const { kind } = matchPage(address);
  // Messages were not a kind of their own when people began to hide parts there.
  if (kind === 'messages') return 'other:messages';
  return kind === 'other' ? `other:${String(pathOf(address).split('/')[1])}` : kind;
}

/** What pages are built around. Without its tabs, or with its message that something is missing, there is no page left. */
const FRAME = '.rbx-tabs-horizontal, [role=tablist], .request-error-page-content';

const own = (title: Element) => !title.closest('.rn, li, a, dialog, [role=dialog], .request-error-page-content');

/** Whether something is only the line with the title, maybe with a button or link next to it. */
const isHead = (element: Element, title: Element): boolean =>
  element === title ||
  /header|heading|title/i.test(String(element.getAttribute('class'))) ||
  [...element.children].every(
    (child) => child.matches('a, button, span, svg') || (child.contains(title) && isHead(child, title)),
  );

/**
 * The parts of a page that have a title, by that title. Roblox either puts a
 * title and what belongs to it into one element, or lets it follow, up to the
 * next line that looks like this one. The title of the page itself is not among
 * them, and what somebody paid for only if `ads` are not wanted anyway.
 */
export function partsOf(content: Element, ads = false): Map<string, HTMLElement[]> {
  const parts = new Map<string, HTMLElement[]>();
  const titles = [...content.querySelectorAll<HTMLElement>(TITLES)].filter(own);
  // The first big title is the one of the page. Roblox has more of them, for parts such as "Recommendations".
  const main = titles.find((title) => title.localName === 'h1');
  const taken: Element[] = [];
  for (const title of titles) {
    if (title === main || title.closest(RECOMMENDED) || taken.some((part) => part.contains(title))) continue;
    const name = String(title.textContent)
      .trim()
      .replace(/\s*\([\d.,+]+\)$/, '')
      .slice(0, LONGEST_NAME);
    let first: HTMLElement = title;
    // No further than needed: a page that is still loading may have only one title so far.
    while (isHead(first, title)) {
      const around = first.parentElement as HTMLElement;
      if (around === content || titles.some((other) => other !== title && around.contains(other))) break;
      first = around;
    }
    const part = [first];
    if (isHead(first, title) && first.parentElement !== content) {
      // What looks like this one starts the next part, and so does anything with a line of its own.
      const ends = (other: Element) =>
        (other.localName === first.localName && other.className === first.className) ||
        other.contains(main ?? null) ||
        other.querySelector(`[class*="header" i] :is(${TITLES})`) !== null;
      for (let next = first.nextElementSibling; next && !ends(next); next = next.nextElementSibling)
        if (!next.matches('.rn')) part.push(next as HTMLElement);
    }
    const alone = part.length === 1 && isHead(first, title);
    if (!name || alone || parts.has(name) || saysSponsored(name)) continue;
    if (part.some((element) => (!ads && isPaid(element)) || element.matches(FRAME) || element.querySelector(FRAME))) continue;
    parts.set(name, part);
    taken.push(...part);
  }
  return parts;
}

/** Leaves out the parts of Roblox's pages that somebody does not want to see. */
export const tidyPages: Run<'tidyPages'> = async (context) => {
  const { vault, signal, each, isOn } = context;
  let saved: Record<string, string[]> = {};
  let touched: HTMLElement[] = [];
  const hidden = (where: string) => saved[where] ?? [];
  const markAlways = markRoot('data-rn-tidy', () => hidden(EVERYWHERE).join(' ') || null, signal);

  const apply = () => {
    for (const part of touched) part.classList.remove('rn-tidied');
    touched = [];
    markAlways();
    const names = hidden(placeName(location.href));
    const content = document.querySelector(CONTENT);
    if (names.length === 0 || !content) return;
    for (const [name, part] of partsOf(content, isOn('hideAds'))) {
      if (!names.includes(name)) continue;
      for (const element of part) element.classList.add('rn-tidied');
      touched.push(...part);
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
    const opened = new AbortController();
    const where = placeName(location.href);
    const content = document.querySelector(CONTENT);
    // Home has more to it: its rows also have an order.
    const seen = ([, part]: [string, HTMLElement[]]) =>
      part.some((element) => element.matches('.rn-tidied') || element.getClientRects().length > 0);
    const names = where === 'home' || !content ? [] : [...partsOf(content, isOn('hideAds'))].filter(seen).map(([name]) => name);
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
    /** The same switch as in the settings, seen from the other side: here, "on" means that they are shown. */
    const ads = () => {
      const shown = !isOn('hideAds');
      const now = h('p');
      const say = (on: boolean) => {
        now.textContent = t(on ? 'partShown' : 'partHidden');
      };
      say(shown);
      const flip = async (on: boolean) => {
        say(on);
        await (await new Settings(vault.settings).load()).set('hideAds', 'on', !on);
      };
      const control = toggle(t('showRow', t('tidy_ads')), shown, (on) => void flip(on));
      // It can be pressed in the settings too, while this is open.
      vault.settings.onChange(async () => {
        const on = !(await new Settings(vault.settings).load()).on('hideAds');
        say(on);
        control.setAttribute('aria-checked', String(on));
      }, opened.signal);
      return h(
        'li',
        { class: 'rn-row' },
        h('div', { class: 'rn-row-text' }, h('strong', {}, t('tidy_ads')), now, h('p', {}, t('adsRule'))),
        control,
      );
    };
    const dialog = openDialog(
      t('tidyPage'),
      [
        h('h3', { class: 'rn-group-title' }, t('onEveryPage')),
        h(
          'ul',
          { class: 'rn-rows' },
          ALWAYS.map((name) => line(EVERYWHERE, name, t(`tidy_${name}`))),
          ads(),
        ),
        // The rows of Home are arranged with a button of their own, which is not there while that is off.
        (where !== 'home' || isOn('homeRows')) && [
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
      ],
      signal,
    );
    dialog.addEventListener('close', () => opened.abort());
  };

  gearEntry(context, t('tidyPage'), open, undefined, true);
  // Roblox can change the words of a title after it was drawn, and a part is saved under those words.
  const words = new MutationObserver(soon);
  signal.addEventListener('abort', () => words.disconnect());
  each(`${CONTENT} :is(${TITLES})`, (title) => {
    if (!title.closest('.rn')) words.observe(title, { characterData: true, childList: true, subtree: true });
    soon();
  });
  // What is paid for can arrive in a part that is already left out. Then that part has to come back.
  each(`${CONTENT} :is(${PAID})`, soon);
  onNavigate(soon, signal);
  // What is paid for is left out only as long as ads are.
  vault.settings.onChange(soon, signal);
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
