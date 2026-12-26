import type { Http } from '../core/http.ts';
import { bool, date, type Infer, id, num, obj, or, some, str } from '../core/schema.ts';
import { url } from './shared.ts';

const sender = obj({ id, name: str, displayName: or(str, '') });

const message = obj({
  id,
  sender,
  subject: str,
  /** With markup, as Roblox shows it. */
  body: str,
  created: date,
  isRead: bool,
  isSystemMessage: bool,
});

export type Message = Infer<typeof message>;

export function messages(http: Http) {
  return {
    /** A page of twenty from the inbox, counted from 0. Reading the list marks nothing as read. */
    inbox: (page: number, signal?: AbortSignal) =>
      http.get(
        url('privatemessages', '/v1/messages', { messageTab: 'inbox', pageSize: 20, pageNumber: page }),
        obj({ collection: some(message), totalPages: num }),
        { signal },
      ),
  };
}
