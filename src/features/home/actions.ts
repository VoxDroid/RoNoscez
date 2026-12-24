import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import { join } from '../../core/join.ts';
import type { Run } from '../../core/runtime.ts';
import { promote } from '../../core/vault.ts';
import { button } from '../../ui/controls.ts';
import { onCard } from '../../ui/hover.ts';
import type { IconName } from '../../ui/icons.ts';
import { toast } from '../../ui/overlays.ts';
import { type Card, cardAt, isPaid } from './card.ts';

/** One floating group of buttons that moves to whichever card is in use. */
export const cardActions: Run<'cardActions'> = ({ api, vault, options, isOn, signal, place }) => {
  let card: Card;
  const bar = h('div', {
    class: 'rn rn-card-actions',
    role: 'toolbar',
    hidden: true,
    onKeydown: (event: KeyboardEvent) => {
      const buttons = [...bar.querySelectorAll<HTMLElement>('button:not([hidden])')];
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (step) buttons.at((buttons.indexOf(event.target as HTMLElement) + step) % buttons.length)?.focus();
      else if (event.key === 'Tab' || event.key === 'Escape') card.link.focus();
      else return;
      // Tab goes on from the card, as if the buttons were part of it.
      if (event.key !== 'Tab' || event.shiftKey) event.preventDefault();
    },
  });

  const save = async (cell: 'pins' | 'hidden') => {
    const { placeId, name } = card;
    const universeId = await api.experiences.ofPlace(placeId, signal).catch(() => null);
    if (signal.aborted) return;
    if (!universeId) return toast(t('error_server'), 'warning');
    const same = (other: { universeId: number }) => other.universeId === universeId;
    await vault[cell].update((saved) => promote(saved, { universeId, placeId, name }, same, 500));
    toast(t(cell === 'pins' ? 'pinned' : 'hidden', name));
  };
  const add = (label: string, icon: IconName, onClick: () => void) => {
    const element = button({ label, icon, size: 'small', iconOnly: true, onClick });
    element.tabIndex = -1;
    bar.append(element);
    return element;
  };
  if (options.play) add(t('play'), 'play', () => join(card.placeId));
  if (options.pin) add(t('pin'), 'pin', () => void save('pins'));
  const hide = options.hide && add(t('hide'), 'eyeOff', () => void save('hidden'));

  const line = () => {
    const box = card.thumb.getBoundingClientRect();
    bar.style.top = `${Math.round(box.top + 6)}px`;
    bar.style.left = `${Math.round(box.right - 6)}px`;
  };
  const enter = (next: Card) => {
    card = next;
    if (!bar.isConnected) place(bar, 'append', document.body);
    // A button that would do nothing is worse than none.
    if (hide) hide.hidden = !isOn('hiddenExperiences') || isPaid(card.link);
    bar.setAttribute('aria-label', card.name);
    bar.hidden = false;
    line();
  };
  const leave = () => {
    bar.hidden = true;
  };
  onCard({ find: cardAt, enter, leave, moved: line, inside: (node) => bar.contains(node) }, signal);
  // The buttons are at the end of the page, so Tab has to be led to them. They are one stop, not three.
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Tab' || event.shiftKey || bar.hidden || event.target !== card.link) return;
      const button = bar.querySelector<HTMLElement>('button:not([hidden])');
      if (!button) return;
      event.preventDefault();
      button.focus();
    },
    { signal },
  );
};
