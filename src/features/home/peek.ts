import { h } from '../../core/dom.ts';
import { ago, full, percent, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { facts } from '../../ui/layout.ts';
import { leave } from '../../ui/motion.ts';
import { putNear } from '../../ui/overlays.ts';
import { rating } from '../experiences/facts.ts';
import { type Card, onCard } from './card.ts';

/** Long enough to skip cards that the pointer only passes over. */
export const PAUSE = 450;

/** A small window with the numbers of an experience, without opening it. */
export const cardPeek: Run<'cardPeek'> = ({ api, signal }) => {
  let timer = 0;
  let window: HTMLElement | null = null;
  let turn = 0;
  let described: Element | null = null;
  let card: Card;

  const close = () => {
    turn++;
    clearTimeout(timer);
    if (window) leave(window);
    window = null;
    described?.removeAttribute('aria-describedby');
    described = null;
  };

  const line = () => {
    if (window) putNear(window, card.link, 8);
  };
  const enter = (next: Card) => {
    card = next;
    const { placeId, link } = next;
    const mine = ++turn;
    const open = async () => {
      const universeId = await api.experiences.ofPlace(placeId, signal);
      if (!universeId) return;
      const [details, votes] = await Promise.all([api.experiences.get(universeId), api.experiences.votes(universeId)]);
      if (!details || mine !== turn) return;
      const share = rating(votes);
      window = h(
        'div',
        { class: 'rn rn-peek', role: 'tooltip', id: 'rn-peek' },
        h('strong', {}, details.name),
        h('p', {}, [t('by', details.creator.name), details.genre_l1].filter(Boolean).join(' · ')),
        facts(
          { label: t('playing'), value: full(details.playing) },
          share === null ? null : { label: t('rating'), value: percent(share, 1) },
          { label: t('visits'), value: short(details.visits) },
          { label: t('serverSize'), value: full(details.maxPlayers) },
          { label: t('updated'), value: ago(details.updated) },
          { label: t('created'), value: ago(details.created) },
        ),
      );
      document.body.append(window);
      line();
      if (!link.hasAttribute('aria-describedby')) {
        link.setAttribute('aria-describedby', 'rn-peek');
        described = link;
      }
    };
    // A preview that cannot load is simply not shown.
    timer = setTimeout(() => void open().catch(() => undefined), PAUSE) as unknown as number;
  };
  onCard({ enter, leave: close, moved: line, inside: () => false }, signal);
  document.addEventListener('keydown', (event) => event.key === 'Escape' && close(), { signal });
};
