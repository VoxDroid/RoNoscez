import { h } from '../../core/dom.ts';
import { ago, full, percent, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { facts } from '../../ui/layout.ts';
import { peek } from '../../ui/peek.ts';
import { rating } from '../experiences/facts.ts';
import { cardAt } from './card.ts';

/** A small window with the numbers of an experience, without opening it. */
export const cardPeek: Run<'cardPeek'> = ({ api, signal }) =>
  peek(
    {
      find: cardAt,
      draw: async ({ placeId }, show) => {
        const universeId = await api.experiences.ofPlace(placeId, signal);
        if (!universeId) return;
        const [details, votes] = await Promise.all([api.experiences.get(universeId), api.experiences.votes(universeId)]);
        if (!details) return;
        const share = rating(votes);
        show([
          h('strong', {}, details.name),
          h('p', {}, [t('by', details.creator.name), details.genre_l1].filter(Boolean).join(' · ')),
          facts(
            { label: t('playing'), value: full(details.playing) },
            share === null ? null : { label: t('rating'), value: percent(share, 1) },
            { label: t('visits'), value: short(details.visits) },
            { label: t('serverSize'), value: full(details.maxPlayers) },
            { label: t('updated'), value: ago(details.updated) },
            { label: t('created'), value: ago(details.created) },
            { label: t('favorites'), value: short(details.favoritedCount) },
          ),
        ]);
      },
    },
    signal,
  );
