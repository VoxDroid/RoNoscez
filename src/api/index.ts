import type { Http } from '../core/http.ts';
import { communities } from './communities.ts';
import { experiences } from './experiences.ts';
import { items } from './items.ts';
import { money } from './money.ts';
import { search } from './search.ts';
import { servers } from './servers.ts';
import { thumbnails } from './thumbnails.ts';
import { users } from './users.ts';

/**
 * Roblox, as the features see it. Every call only reads: nothing in RoNoscez
 * can buy, send, join, leave or change anything on an account.
 */
export function createApi(http: Http) {
  return {
    forget: (prefix?: string) => http.forget(prefix),
    communities: communities(http),
    experiences: experiences(http),
    items: items(http),
    money: money(http),
    search: search(http),
    servers: servers(http),
    thumbnails: thumbnails(http),
    users: users(http),
  };
}

export type Api = ReturnType<typeof createApi>;
