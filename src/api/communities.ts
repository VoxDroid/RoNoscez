import type { Http } from '../core/http.ts';
import { bool, date, type Infer, id, num, obj, or, some, str } from '../core/schema.ts';
import { allPages, HOUR, MINUTE, pageOf, url } from './shared.ts';

const community = obj({
  id,
  name: str,
  memberCount: num,
  description: or(str, ''),
  /** Communities that were left behind have none. */
  owner: or(obj({ userId: id, displayName: str }), null),
  publicEntryAllowed: or(bool, false),
});
const work = obj({ id, name: str, rootPlace: obj({ id }), placeVisits: or(num, 0), created: date, updated: date });

const rank = obj({ name: str, rank: num, memberCount: or(num, 0), isBase: or(bool, false) });

export type Rank = Infer<typeof rank>;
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

    /** The ranks, the highest first. */
    async ranks(groupId: number, signal?: AbortSignal): Promise<Rank[]> {
      const { roles } = await http.get(url('groups', `/v1/groups/${groupId}/roles`), obj({ roles: some(rank) }), {
        ttl: 5 * MINUTE,
        signal,
      });
      // Rank 0 is for visitors. The base role can count everybody once more, who are in a role of the same rank already.
      const twice = (role: Rank) => {
        const others = roles.filter((other) => other !== role && other.rank === role.rank);
        return others.reduce((sum, { memberCount }) => sum + memberCount, 0) * 2 >= role.memberCount && others.length > 0;
      };
      const real = roles.filter((role) => role.rank > 0 && !(role.isBase && twice(role)));
      return real.sort((a, b) => b.rank - a.rank);
    },

    /** The communities that the person who is signed in has asked to join. */
    async pending(signal?: AbortSignal): Promise<Community[]> {
      const shape = obj({ data: some(community) });
      return (await http.get(url('groups', '/v1/user/groups/pending'), shape, { ttl: MINUTE, signal })).data;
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
