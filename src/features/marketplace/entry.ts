import type { Api } from '../../api/index.ts';
import type { ThumbnailKind } from '../../api/thumbnails.ts';
import { type Child, h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Bought } from '../../core/spent.ts';
import { icon } from '../../ui/icons.ts';
import { picture } from '../../ui/picture.ts';

const NAMES = {
  Asset: () => t('bought_Asset'),
  Bundle: () => t('bought_Bundle'),
  GamePass: () => t('bought_GamePass'),
  DeveloperProduct: () => t('bought_DeveloperProduct'),
  PrivateServer: () => t('bought_PrivateServer'),
  RobloxProduct: () => t('bought_RobloxProduct'),
  Trade: () => t('bought_Trade'),
  Transfer: () => t('bought_Transfer'),
};

/** What Roblox calls "DeveloperProduct", in words. A kind that is new here is at least taken apart. */
export function kindName(type: string): string {
  if (Object.hasOwn(NAMES, type)) return NAMES[type as keyof typeof NAMES]();
  return type.replace(/([a-z])([A-Z])/g, '$1 $2') || t('unknown');
}

/** Things that have a page and a picture of their own. */
const PAGES: Record<string, [address: (id: number) => string, kind: ThumbnailKind]> = {
  Asset: [(id) => `/catalog/${id}/item`, 'Asset'],
  Bundle: [(id) => `/bundles/${id}/item`, 'BundleThumbnail'],
  GamePass: [(id) => `/game-pass/${id}/pass`, 'GamePass'],
};

type Thing = Pick<Bought, 'type' | 'id' | 'name' | 'place' | 'universe' | 'who'>;

export const titleOf = ({ name, place, who }: Thing): string => name || place || who || t('unknown');

/** One line of a list of transactions: a picture, what it was, and `side` at the end. */
export function entryRow(api: Api, thing: Thing, side: Child): HTMLElement {
  const own = thing.id > 0 ? PAGES[thing.type] : undefined;
  const title = titleOf(thing);
  const image = own
    ? api.thumbnails.get(own[1], thing.id)
    : thing.universe > 0
      ? api.thumbnails.get('GameIcon', thing.universe)
      : null;
  return h(
    'article',
    { class: 'rn-row rn-entry' },
    image
      ? picture(image)
      : h(
          'span',
          { class: 'rn-picture rn-stand-in' },
          icon(thing.type === 'Trade' ? 'refresh' : thing.type === 'Transfer' ? 'person' : 'bag'),
        ),
    h(
      'div',
      { class: 'rn-row-text' },
      own ? h('a', { href: own[0](thing.id), title }, title) : h('strong', { title }, title),
      h(
        'p',
        {},
        [thing.type && kindName(thing.type), thing.place || thing.who].filter((part) => part && part !== title).join(' · '),
      ),
    ),
    h('div', { class: 'rn-row-side' }, side),
  );
}
