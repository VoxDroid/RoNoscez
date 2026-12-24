import { fill, h } from '../../core/dom.ts';
import { ago, moment, percent, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { icon } from '../../ui/icons.ts';
import { moreList, panel } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { rating } from '../experiences/facts.ts';

/** For how long an update counts as news. */
const NEWS = 3 * 24 * 60 * 60_000;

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
          details &&
            Date.now() - details.updated < NEWS &&
            h('span', { class: 'rn-news', title: moment(details.updated) }, t('updatedAgo', ago(details.updated))),
        );
      })
      // The tile still works as a link without its numbers.
      .catch(() => undefined);
    return h(
      'a',
      { class: 'rn-tile', href: `/games/${pin.placeId}/experience`, title: pin.name },
      picture(api.thumbnails.get('GameIcon', pin.universeId)),
      h('span', { class: 'rn-tile-name' }, pin.name),
      numbers,
    );
  };

  const draw = (list: readonly Pin[]) => {
    root.hidden = list.length === 0;
    fill(body, moreList(list, tile, 24, 'rn-tiles'));
  };
  draw(await vault.pins.get());
  vault.pins.onChange(draw, signal);
  if (page.kind !== 'home') {
    place(root, 'before', await first('.games-list-container'));
    return;
  }
  const home = await first('#HomeContainer');
  // Below the title of the page, if it has one.
  const title = home.querySelector(':scope > .section:has(h1)');
  if (title) place(root, 'after', title);
  else place(root, 'prepend', home);
};
