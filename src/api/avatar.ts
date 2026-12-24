import type { Http } from '../core/http.ts';
import { arr, bool, type Infer, id, map, num, obj, or, type Parser, some, str } from '../core/schema.ts';
import { allPages, url } from './shared.ts';

/** Where and how large something is worn. It goes back to Roblox exactly as it came. */
const untouched: Parser<unknown> = (value) => value ?? undefined;

// Strict, unlike most lists here: something that was skipped would be taken off by the next save.
const worn = obj({ assets: arr(obj({ id, name: str, assetType: obj({ id: num }), meta: untouched })) });

const owned = obj({ itemId: id, itemName: str, availabilityStatus: or(str, 'Available') });
const inventory = obj({ avatarInventoryItems: some(owned), nextPageToken: or(str, '') });

export type WornNow = Infer<typeof worn>['assets'][number];

/** What is saved about one thing that is worn. */
export interface ToWear {
  id: number;
  meta?: unknown;
}

export function avatar(http: Http) {
  return {
    /** Who Roblox takes the browser for right now, which can be somebody else than when the page was opened. */
    owner: async (signal?: AbortSignal): Promise<number> =>
      (await http.get(url('users', '/v1/users/authenticated'), obj({ id }), { fresh: true, signal })).id,

    /** Everything that the person who is signed in wears at this moment. */
    worn: async (signal?: AbortSignal): Promise<WornNow[]> =>
      (await http.get(url('avatar', '/v2/avatar/avatar'), worn, { fresh: true, signal })).assets,

    /** What somebody has of one kind, newest first. */
    owned: (assetType: number, signal: AbortSignal, onPage: (soFar: { id: number; name: string }[]) => void) =>
      allPages(
        async (pageToken) => {
          const address = url('avatar', '/v1/avatar-inventory', {
            sortOption: 'recentAdded',
            pageLimit: 50,
            'itemCategories[0].ItemSubType': assetType,
            'itemCategories[0].ItemType': 'Asset',
            pageToken,
          });
          const page = await http.get(address, inventory, { ttl: 0, signal });
          const data = page.avatarInventoryItems
            .filter((item) => item.availabilityStatus === 'Available')
            .map((item) => ({ id: item.itemId, name: item.itemName }));
          return { data, next: page.nextPageToken || null };
        },
        40,
        onPage,
      ),

    /**
     * Wears exactly these things and takes off everything else. This is the only
     * call in RoNoscez that changes something on an account. Returns what Roblox
     * did not accept.
     */
    async wear(assets: readonly ToWear[]): Promise<{ success: boolean; refused: number[] }> {
      const answer = map(obj({ success: bool, invalidAssetIds: or(some(id), []) }), ({ success, invalidAssetIds }) => ({
        success,
        refused: invalidAssetIds,
      }));
      return http.post(url('avatar', '/v2/avatar/set-wearing-assets'), { assets }, answer, { once: true });
    },
  };
}
