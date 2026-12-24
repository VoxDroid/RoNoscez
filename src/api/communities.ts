import type { Http } from '../core/http.ts';
import { date, type Infer, id, num, obj, or, some, str } from '../core/schema.ts';
import { allPages, HOUR, MINUTE, pageOf, url } from './shared.ts';

const community = obj({ id, name: str, memberCount: num });
const work = obj({ id, name: str, rootPlace: obj({ id }), placeVisits: or(num, 0), created: date, updated: date });

export type Community = Infer<typeof community>;
export type Work = Infer<typeof work>;

export function communities(http: Http) {
  return {
    get: (groupId: number, signal?: AbortSignal) =>
      http.get(url('groups', `/v1/groups/${groupId}`), community, { ttl: 5 * MINUTE, signal }),

    async created(groupId: number, signal?: AbortSignal): Promise<number | null> {
      const shape = obj({ data: some(obj({ created: date })) });
      const { data } = await http.get(url('groups', '/v2/groups', { groupIds: groupId }), shape, { ttl: HOUR, signal });
      return data[0]?.created ?? null;
    },

    experiences: (groupId: number, signal?: AbortSignal) =>
      allPages(
        (cursor) =>
          http.get(
            url('games', `/v2/groups/${groupId}/games`, { accessFilter: 2, limit: 100, sortOrder: 'Desc', cursor }),
            pageOf(work),
            { ttl: 5 * MINUTE, signal },
          ),
        10,
      ),
  };
}
