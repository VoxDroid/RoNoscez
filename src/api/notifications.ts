import type { Http } from '../core/http.ts';
import { obj, or, record, some, str } from '../core/schema.ts';
import { url } from './shared.ts';

const words = or(obj({ text: str }), null);
const state = obj({ visualItems: obj({ textBody: some(obj({ title: words, label: words })) }) });
const notice = obj({ content: obj({ notificationType: str, currentState: str, states: record(or(state, null)) }) });

/** A notification: what kind it is, and the texts that its card shows. */
export interface Notice {
  type: string;
  texts: string[];
}

export function notifications(http: Http) {
  return {
    /** The list behind the bell, twenty at a time, as Roblox asks for it. Reading it changes nothing. */
    async recent(startIndex: number, signal?: AbortSignal): Promise<Notice[]> {
      const address = url('notifications', '/v2/stream-notifications/get-recent', { maxRows: 20, startIndex });
      const found = await http.get(address, some(notice), { ttl: 0, signal });
      return found.map(({ content: { notificationType, currentState, states } }) => {
        const shown = new Map(Object.entries(states)).get(currentState)?.visualItems.textBody ?? [];
        const texts = shown.flatMap(({ title, label }) => [title?.text, label?.text]).filter((text) => text !== undefined);
        return { type: notificationType, texts };
      });
    },
  };
}
