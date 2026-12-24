import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import { join } from '../../core/join.ts';
import type { Run } from '../../core/runtime.ts';
import { promote } from '../../core/vault.ts';
import { button } from '../../ui/controls.ts';
import type { IconName } from '../../ui/icons.ts';
import { toast } from '../../ui/overlays.ts';
import { type Card, onCard } from './card.ts';

/** One floating group of buttons that moves to whichever card is in use. */
export const cardActions: Run<'cardActions'> = ({ api, vault, options, signal, place }) => {
  let card: Card;
  const bar = h('div', { class: 'rn rn-card-actions', hidden: true });

  const save = async (cell: 'pins' | 'hidden') => {
    const { placeId, name } = card;
    const universeId = await api.experiences.ofPlace(placeId, signal).catch(() => null);
    if (signal.aborted) return;
    if (!universeId) return toast(t('error_server'), 'warning');
    const same = (other: { universeId: number }) => other.universeId === universeId;
    await vault[cell].update((saved) => promote(saved, { universeId, placeId, name }, same, 500));
    toast(t(cell === 'pins' ? 'pinned' : 'hidden', name));
  };
  const add = (label: string, icon: IconName, onClick: () => void) =>
    bar.append(button({ label, icon, size: 'small', iconOnly: true, onClick }));
  if (options.play) add(t('play'), 'play', () => join(card.placeId));
  if (options.pin) add(t('pin'), 'pin', () => void save('pins'));
  if (options.hide) add(t('hide'), 'eyeOff', () => void save('hidden'));

  onCard(
    (next) => {
      card = next;
      if (!bar.isConnected) place(bar, 'append', document.body);
      const box = card.thumb.getBoundingClientRect();
      bar.hidden = false;
      bar.style.top = `${Math.round(box.top + 6)}px`;
      bar.style.left = `${Math.round(box.right - 6)}px`;
    },
    () => {
      bar.hidden = true;
    },
    (node) => bar.contains(node),
    signal,
  );
};
