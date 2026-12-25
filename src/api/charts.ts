import type { Http } from '../core/http.ts';
import { bool, type Infer, id, num, obj, or, some, str } from '../core/schema.ts';
import { allPages, MINUTE, url } from './shared.ts';

const charted = obj({
  universeId: id,
  rootPlaceId: id,
  name: str,
  playerCount: or(num, 0),
  totalUpVotes: or(num, 0),
  totalDownVotes: or(num, 0),
  genreL1: or(str, ''),
  /** In the language of the page, as in "Maturity: Mild". */
  ageRecommendationDisplayName: or(str, ''),
  isSponsored: or(bool, false),
});
const chart = obj({ sortId: str, sortDisplayName: or(str, ''), games: or(some(charted), []) });
const page = obj({ sorts: some(chart), nextSortsPageToken: or(str, '') });

export type Charted = Infer<typeof charted>;
export type Chart = Infer<typeof chart>;

/** Roblox asks for one, but does not use it for what it answers. */
const SESSION = '00000000-0000-4000-8000-000000000000';

export function charts(http: Http) {
  return {
    /** Every chart with what is in it, about a hundred experiences each. */
    async all(device: string, country: string, signal?: AbortSignal): Promise<Chart[]> {
      const { data } = await allPages(async (sortsPageToken) => {
        const address = url('apis', '/explore-api/v1/get-sorts', { sessionId: SESSION, device, country, sortsPageToken });
        const { sorts, nextSortsPageToken } = await http.get(address, page, { ttl: 5 * MINUTE, signal });
        return { data: sorts, next: nextSortsPageToken || null };
      }, 10);
      return data;
    },
  };
}
