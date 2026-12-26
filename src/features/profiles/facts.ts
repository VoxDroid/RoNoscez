import type { Collectible } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, moment, short } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { empty, facts, moreList, pill } from '../../ui/layout.ts';
import { copyText, openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { robux } from '../../ui/robux.ts';
import { at, shelf } from '../../ui/shelf.ts';

type Sort = 'dearest' | 'cheapest' | 'name';

export interface Holding extends Collectible {
  copies: number;
}

/** Puts copies of the same item together and adds up what they are worth. */
export function stack(list: readonly Collectible[]): Holding[] {
  const found = new Map<number, Holding>();
  for (const item of list) {
    const known = found.get(item.assetId);
    if (known) known.copies++;
    else found.set(item.assetId, { ...item, copies: 1 });
  }
  return [...found.values()];
}

export function sortHoldings(list: readonly Holding[], sort: Sort): Holding[] {
  return [...list].sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name);
    return (sort === 'dearest' ? -1 : 1) * (a.recentAveragePrice - b.recentAveragePrice);
  });
}

export const totalRap = (list: readonly Collectible[]) => list.reduce((sum, item) => sum + item.recentAveragePrice, 0);

export const profileFacts: Run<'profileFacts'> = async (context) => {
  const { api, page, signal, place, first } = context;
  const userId = (page as { id: number }).id;
  const header = await first('.user-profile-header');

  const chip = (label: string, name: 'copy' | 'clock' | 'bag', hint: string, onClick: () => void) => {
    const element = button({ label, icon: name, size: 'small', onClick });
    element.title = hint;
    return element;
  };
  const showId = at(
    'id',
    chip(t('userId', userId), 'copy', t('copyHint'), () => void copyText(String(userId))),
  );
  // Looks like the facts beside it, and can still be pressed. It leads to the name, so streamer mode covers it.
  showId.classList.add('rn-plain', 'rn-user-id');
  const joined = at('joined', h('span', { class: 'rn-slot' }));
  const worth = at('collectibles', h('span', { class: 'rn-slot' }));
  shelf(place, header, joined, worth, showId);

  const collection = (items: Collectible[], complete: boolean) => {
    const holdings = stack(items);
    const rap = totalRap(items);
    const list = h('div');
    let sort: Sort = 'dearest';
    let text = '';
    const draw = () => {
      const visible = sortHoldings(holdings, sort).filter((item) => item.name.toLowerCase().includes(text));
      fill(
        list,
        visible.length === 0
          ? empty(t('nothingMatches'))
          : moreList(
              visible,
              (item) =>
                h(
                  'a',
                  { class: 'rn-tile', href: `/catalog/${item.assetId}/item`, title: item.name },
                  picture(api.thumbnails.get('Asset', item.assetId)),
                  h('span', { class: 'rn-tile-name' }, item.name),
                  h(
                    'span',
                    { class: 'rn-tile-numbers' },
                    robux(item.recentAveragePrice),
                    item.copies > 1 && `×${full(item.copies)}`,
                  ),
                ),
              24,
              'rn-tiles',
            ),
      );
    };
    const sorts = (['dearest', 'cheapest', 'name'] as const).map((value) => ({ value, label: t(`sort_${value}`) }));
    draw();
    openDialog(
      t('collectibles'),
      [
        facts(
          { label: t('rapTotal'), value: robux(rap), hint: t('rapHint') },
          { label: t('itemsOwned'), value: full(items.length) },
          { label: t('differentItems'), value: full(holdings.length) },
        ),
        !complete && h('p', { class: 'rn-note' }, t('firstItemsOnly', full(items.length))),
        h(
          'div',
          { class: 'rn-toolbar' },
          searchBox(t('searchItems'), (value) => {
            text = value.toLowerCase();
            draw();
          }),
          select(t('sort'), sorts, sort, (value) => {
            sort = value;
            draw();
          }),
        ),
        list,
      ],
      signal,
      'rn-wide-dialog',
    );
  };

  await Promise.all([
    api.users.get(userId, signal).then((user) => {
      const age = ago(user.created);
      joined.append(pill(t('joinedOn', day(user.created)), 'clock', `${moment(user.created)} (${age})`));
    }),
    api.users.collectibles(userId, signal).then(
      ({ data, complete }) => {
        if (data.length === 0) return;
        const label = t('rap', `${short(totalRap(data))}${complete ? '' : '+'}`);
        worth.append(chip(label, 'bag', plural('collectibleCount', data.length), () => collection(data, complete)));
      },
      (error) => {
        // Many people keep their inventory private. That is worth saying, not failing over.
        if (!(error instanceof ApiError && error.kind === 'forbidden')) throw error;
        // Not in the place of the collectibles: this is a fact, and stands among those.
        shelf(place, header, at('privateInventory', pill(t('privateInventory'), 'bag')));
      },
    ),
  ]);
};
