import type { Http } from '../core/http.ts';
import { avatar } from './avatar.ts';
import { charts } from './charts.ts';
import { communities } from './communities.ts';
import { experiences } from './experiences.ts';
import { items } from './items.ts';
import { messages } from './messages.ts';
import { money } from './money.ts';
import { notifications } from './notifications.ts';
import { search } from './search.ts';
import { servers } from './servers.ts';
import { thumbnails } from './thumbnails.ts';
import { trades } from './trades.ts';
import { users } from './users.ts';

/**
 * Roblox, as the features see it. Every call only reads. Nothing in RoNoscez
 * can buy, send, join or leave anything.
 */
export function createApi(http: Http) {
  return {
    forget: (prefix?: string) => http.forget(prefix),
    avatar: avatar(http),
    charts: charts(http),
    communities: communities(http),
    experiences: experiences(http),
    items: items(http),
    messages: messages(http),
    money: money(http),
    notifications: notifications(http),
    search: search(http),
    servers: servers(http),
    thumbnails: thumbnails(http),
    trades: trades(http),
    users: users(http),
  };
}

export type Api = ReturnType<typeof createApi>;
