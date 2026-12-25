import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { moreList, panel } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { ITEM_ANCHOR, type ItemPage } from './facts.ts';
import { itemPanel } from './panels.ts';

/** The bundles that contain an item, which is often the only way to get it. */
export const itemBundles: Run<'itemBundles'> = async ({ api, page, signal, place, first }) => {
  const { id, type } = page as ItemPage;
  if (type === 'Bundle') return;
  const anchor = await first(ITEM_ANCHOR);
  const bundles = await api.items.bundles(id, signal);
  if (bundles.length === 0) return;
  const { root, body } = panel(t('itemBundles'), 'item-bundles');
  body.append(
    moreList(
      bundles,
      (bundle) =>
        h(
          'a',
          { class: 'rn-tile', href: `/bundles/${bundle.id}`, title: bundle.name },
          picture(api.thumbnails.get('BundleThumbnail', bundle.id)),
          h('span', { class: 'rn-tile-name' }, bundle.name),
        ),
      12,
      'rn-tiles',
    ),
  );
  itemPanel(place, anchor, 'bundles', root);
};
