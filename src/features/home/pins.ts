import { fill, h } from '../../core/dom.ts';
import { percent, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { icon } from '../../ui/icons.ts';
import { panel } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { rating } from '../experiences/facts.ts';

type Pin = { universeId: number; placeId: number; name: string };

/** A row of pinned experiences at the top of Home and Charts. */
export const pins: Run<'pins'> = async ({ api, vault, page, signal, place, first }) => {
  const { root, body } = panel(t('pinnedExperiences'), 'pins');

  const tile = (pin: Pin) => {
    const numbers = h('span', { class: 'rn-tile-numbers' });
    void Promise.all([api.experiences.get(pin.universeId), api.experiences.votes(pin.universeId)])
      .then(([details, votes]) => {
        const share = rating(votes);
        fill(
          numbers,
          share !== null && h('span', { title: t('rating') }, icon('check', 14), percent(share)),
          details && h('span', { title: t('playing') }, icon('users', 14), short(details.playing)),
        );
      })
      // The tile still works as a link without its numbers.
      .catch(() => undefined);
    return h(
      'li',
      {},
      h(
        'a',
        { class: 'rn-tile', href: `/games/${pin.placeId}/experience`, title: pin.name },
        picture(api.thumbnails.get('GameIcon', pin.universeId)),
        h('span', { class: 'rn-tile-name' }, pin.name),
        numbers,
      ),
    );
  };

  const draw = (list: readonly Pin[]) => {
    root.hidden = list.length === 0;
    fill(body, h('ul', { class: 'rn-tiles' }, list.map(tile)));
  };
  draw(await vault.pins.get());
  vault.pins.onChange(draw, signal);
  if (page.kind === 'home') place(root, 'prepend', await first('#HomeContainer'));
  else place(root, 'before', await first('.games-list-container'));
};
