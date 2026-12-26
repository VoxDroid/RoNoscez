import { h, sideways } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import { join } from '../../core/join.ts';
import type { Run } from '../../core/runtime.ts';
import { promote } from '../../core/vault.ts';
import { button } from '../../ui/controls.ts';
import { onCard } from '../../ui/hover.ts';
import type { IconName } from '../../ui/icons.ts';
import { toast } from '../../ui/overlays.ts';
import { type Card, cardAt, isPaid } from './card.ts';
import { offerMaker } from './hidden.ts';
import { offerFolder } from './pins.ts';
import { friendsOn, serverOf } from './playing.ts';

/** A card that the buttons are for. One without a name is a small picture, and a single server is not the experience. */
function usable(target: EventTarget | null): Card | null {
  const card = cardAt(target);
  return card?.name && !card.link.hash.startsWith('#!/game-instances') ? card : null;
}

/** Hidden or taken out of the page. */
const inSight = ({ link, thumb }: Card) => link.checkVisibility() || thumb.checkVisibility();

/** The links of the cards that can be seen, in their order on the page. */
const cardsInSight = () =>
  [...document.querySelectorAll<HTMLAnchorElement>('a[href*="/games/"]')].filter((link) => {
    const card = usable(link);
    return card && inSight(card);
  });

/** One floating group of buttons that moves to whichever card is in use. */
export const cardActions: Run<'cardActions'> = ({ api, vault, options, isOn, signal, place }) => {
  let card: Card;
  const bar = h('div', {
    class: 'rn rn-card-actions',
    role: 'toolbar',
    hidden: true,
    onKeydown: (event: KeyboardEvent) => {
      const buttons = [...bar.querySelectorAll<HTMLElement>('button:not([hidden])')];
      const step = sideways(event);
      if (step) buttons.at((buttons.indexOf(event.target as HTMLElement) + step) % buttons.length)?.focus();
      else if (event.key === 'Tab' || event.key === 'Escape') card.link.focus();
      else return;
      // Tab goes on from the card, as if the buttons were part of it.
      if (event.key !== 'Tab' || event.shiftKey) event.preventDefault();
    },
  });

  let pinned = new Set<number>();
  /** Pin or Unpin, whichever does something for this card. The focus goes along. */
  const mark = () => {
    if (pin && unpin) {
      const active = pinned.has(card.placeId);
      const next = active ? unpin : pin;
      const focused = document.activeElement === (active ? pin : unpin);
      // With the row of pins switched off, nothing new goes into it. What is there can still be let go.
      pin.hidden = active || !isOn('pins');
      unpin.hidden = !active;
      if (focused) (next.hidden ? card.link : next).focus();
    }
    // Without a single button that does something, not even the ground of the bar is there.
    bar.hidden = !bar.querySelector('button:not([hidden])');
  };
  const known = (list: readonly { placeId: number }[]) => {
    pinned = new Set(list.map((entry) => entry.placeId));
    if (!bar.hidden) mark();
  };

  const unpinNow = async () => {
    const { placeId, name } = card;
    const before = await vault.pins.get();
    const at = before.findIndex((entry) => entry.placeId === placeId);
    const entry = before[at];
    if (!entry) return;
    await vault.pins.update((saved) => saved.filter((other) => other.universeId !== entry.universeId));
    toast(t('unpinned', name), 'check', () => void vault.pins.update((saved) => saved.toSpliced(at, 0, entry)));
  };
  const save = async (cell: 'pins' | 'hidden') => {
    const { placeId, name } = card;
    const universeId = await api.experiences.ofPlace(placeId, signal).catch(() => null);
    // What a card calls it is only for when Roblox does not say.
    const known = universeId ? await api.experiences.get(universeId).catch(() => null) : null;
    if (signal.aborted) return;
    if (!universeId) return void toast(t('error_server'), 'warning');
    const label = known?.name || name;
    const same = (other: { universeId: number }) => other.universeId === universeId;
    await vault[cell].update((saved) => promote(saved, { universeId, placeId, name: label }, same, 500));
    const more = cell === 'pins' ? await offerFolder(vault, universeId) : known?.creator && offerMaker(api, vault, known.creator);
    toast(
      t(cell === 'pins' ? 'pinned' : 'hidden', label),
      'check',
      () => void vault[cell].update((saved) => saved.filter((other) => !same(other))),
      undefined,
      more,
    );
  };
  /** The card whose Play still waits to hear where the friends are. */
  let asking: HTMLAnchorElement | null = null;
  /** Called only where there is a button for Play. */
  const showWaiting = () => {
    const button = start as HTMLButtonElement;
    if (asking === card.link) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
  };
  const play = async () => {
    const { link, placeId } = card;
    // A second press would start Roblox a second time.
    if (asking === link) return;
    asking = link;
    showWaiting();
    const friends = friendsOn.get(link);
    const there = friends && (await serverOf(api, friends, placeId, signal));
    // A press on another card in the meantime counts instead.
    if (signal.aborted || asking !== link) return;
    asking = null;
    showWaiting();
    join(there?.placeId ?? placeId, there?.serverId);
    // Playing is a visit too, so an update that somebody went to play is no news any more.
    if (!isOn('freshUpdates')) return;
    const universeId = await api.experiences.ofPlace(placeId, signal).catch(() => null);
    if (universeId) await vault.visits.update((visits) => ({ ...visits, [universeId]: Date.now() }));
  };
  const add = (label: string, icon: IconName, onClick: () => void) => {
    const element = button({ label, icon, size: 'small', iconOnly: true, onClick });
    element.tabIndex = -1;
    bar.append(element);
    return element;
  };
  const start = options.play && add(t('play'), 'play', () => void play());
  const pin = options.pin && add(t('pin'), 'pin', () => void save('pins'));
  const unpin = options.pin && add(t('unpin'), 'pinned', () => void unpinNow());
  const hide = options.hide && add(t('hide'), 'eyeOff', () => void save('hidden'));

  const line = () => {
    const box = card.thumb.getBoundingClientRect();
    bar.style.top = `${Math.round(box.top + 6)}px`;
    bar.style.left = `${Math.round(box.right - 6)}px`;
  };
  /** Where the card with the keyboard is among those in sight, so that the one that takes its place can get it. */
  let spot = 0;
  bar.addEventListener('focusin', () => {
    const at = cardsInSight().indexOf(card.link);
    if (at >= 0) spot = at;
  });
  // What is unpinned or hidden goes away, and the buttons would stay over the next card, still about the one that is gone.
  const watch = new MutationObserver(() => {
    if (inSight(card)) return;
    const held = bar.querySelector(':focus-visible');
    leave();
    if (!held) return;
    const links = cardsInSight();
    (links[spot] ?? links.at(-1))?.focus();
  });
  const enter = (next: Card) => {
    // With all of them turned off, there is nothing to show.
    if (!bar.firstChild) return;
    card = next;
    if (!bar.isConnected) place(bar, 'append', document.body);
    // A friend's face is on the tile, so its button goes to where that friend is.
    if (start) {
      start.title = t(friendsOn.has(card.link) ? 'join' : 'play');
      start.setAttribute('aria-label', start.title);
      showWaiting();
    }
    // A button that would do nothing is worse than none. A pinned one stays where it is, hidden or not.
    if (hide) hide.hidden = !isOn('hiddenExperiences') || isPaid(card.link) || card.link.closest('.rn-pins') !== null;
    bar.setAttribute('aria-label', card.name);
    bar.hidden = false;
    mark();
    line();
    watch.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
  };
  const leave = () => {
    watch.disconnect();
    bar.hidden = true;
  };
  void vault.pins.get().then(known);
  vault.pins.onChange(known, signal);
  onCard({ find: usable, enter, leave, moved: line, inside: (node) => bar.contains(node) }, signal);
  // The buttons are at the end of the page, so Tab has to be led to them. They are one stop, not three.
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Tab' || event.shiftKey || bar.hidden || event.target !== card.link) return;
      event.preventDefault();
      // A bar that shows has a button.
      (bar.querySelector('button:not([hidden])') as HTMLElement).focus();
    },
    { signal },
  );
};
