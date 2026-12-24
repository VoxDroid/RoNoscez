import type { Http } from '../core/http.ts';
import { type Infer, id, num, obj, or, some, str } from '../core/schema.ts';
import { MINUTE, url } from './shared.ts';

const game = obj({ universeId: id, rootPlaceId: id, name: str, playerCount: or(num, 0) });
const person = obj({ id, name: str, displayName: str });
const community = obj({ id, name: str, memberCount: or(num, 0) });

export type FoundExperience = Infer<typeof game>;
export type FoundUser = Infer<typeof person>;
export type FoundCommunity = Infer<typeof community>;

export function search(http: Http) {
  return {
    async experiences(text: string, session: string, signal?: AbortSignal): Promise<FoundExperience[]> {
      const shape = obj({ searchResults: some(obj({ contents: some(game) })) });
      const address = url('apis', '/search-api/omni-search', { searchQuery: text, pageType: 'all', sessionId: session });
      const { searchResults } = await http.get(address, shape, { ttl: MINUTE, signal });
      return searchResults.flatMap((group) => group.contents);
    },

    /** The user with exactly this name, if there is one. */
    async user(name: string, signal?: AbortSignal): Promise<FoundUser | null> {
      const body = { usernames: [name], excludeBannedUsers: false };
      const { data } = await http.post(url('users', '/v1/usernames/users'), body, obj({ data: some(person) }), { signal });
      return data[0] ?? null;
    },

    async communities(name: string, signal?: AbortSignal): Promise<FoundCommunity[]> {
      const address = url('groups', '/v1/groups/search/lookup', { groupName: name });
      return (await http.get(address, obj({ data: some(community) }), { ttl: MINUTE, signal })).data;
    },
  };
}
