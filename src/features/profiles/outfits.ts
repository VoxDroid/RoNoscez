import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { empty, loadInto, moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { at, shelf } from '../../ui/shelf.ts';
import { priceList } from './outfit.ts';

/** The outfits that somebody saved, and what is in each. Roblox lets everybody ask, but shows them nowhere. */
export const savedOutfits: Run<'savedOutfits'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.user-profile-header');

  const look = (outfit: { id: number; name: string }) => {
    const body = h('div');
    openDialog(outfit.name, body, signal);
    void loadInto({
      into: body,
      signal,
      load: async () => {
        const worn = await api.users.outfit(outfit.id, signal);
        return api.items.many(
          worn.map((asset) => ({ id: asset.id, type: 'Asset' as const })),
          signal,
        );
      },
      show: (items) => (items.length > 0 ? priceList(api, items) : empty(t('emptyOutfit'))),
    });
  };
  const show = () => {
    const body = h('div');
    openDialog(t('savedOutfits'), body, signal, 'rn-wide-dialog');
    void loadInto({
      into: body,
      signal,
      load: () => api.users.outfits(id, signal),
      show: ({ data, complete }) => {
        if (data.length === 0) return empty(t('noOutfits'));
        return [
          h('p', { class: 'rn-note' }, t('outfitsAbout', `${full(data.length)}${complete ? '' : '+'}`)),
          moreList(
            data,
            (outfit) =>
              h(
                'button',
                { type: 'button', class: 'rn-tile', title: outfit.name, onClick: () => look(outfit) },
                picture(api.thumbnails.get('Outfit', outfit.id)),
                h('span', { class: 'rn-tile-name' }, outfit.name),
              ),
            24,
            'rn-tiles',
          ),
        ];
      },
    });
  };
  shelf(place, header, at('outfits', button({ label: t('savedOutfits'), icon: 'person', size: 'small', onClick: show })));
};
