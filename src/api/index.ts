import type { Http } from '../core/http.ts';
import { avatar } from './avatar.ts';
import { communities } from './communities.ts';
import { experiences } from './experiences.ts';
import { items } from './items.ts';
import { money } from './money.ts';
import { search } from './search.ts';
import { servers } from './servers.ts';
import { thumbnails } from './thumbnails.ts';
import { trades } from './trades.ts';
import { users } from './users.ts';

/**
 * Roblox, as the features see it. Every call only reads, except `avatar.wear`,
 * which changes what you wear when you press Save. Nothing in RoNoscez can buy,
 * send, join or leave anything.
 */
export function createApi(http: Http) {
  return {
    forget: (prefix?: string) => http.forget(prefix),
    avatar: avatar(http),
    communities: communities(http),
    experiences: experiences(http),
    items: items(http),
    money: money(http),
    search: search(http),
    servers: servers(http),
    thumbnails: thumbnails(http),
    trades: trades(http),
    users: users(http),
  };
}

export type Api = ReturnType<typeof createApi>;
