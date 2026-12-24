import type { Http } from '../core/http.ts';
import { date, type Infer, id, map, num, obj, oneOf, or, some, str } from '../core/schema.ts';
import { HOUR, MINUTE, type PageOf, pageOf, url } from './shared.ts';

const person = obj({ id, name: str, displayName: str });
const trade = obj({ id, user: person, created: date, status: or(str, '') });

const thing = obj({
  itemName: str,
  // Roblox writes this number as a text.
  itemTarget: obj({ itemType: oneOf('Asset', 'Bundle'), targetId: map(or(str, ''), Number) }),
  recentAveragePrice: or(num, 0),
});
const offer = obj({ user: obj({ id }), robux: or(num, 0), items: some(thing) });
const details = obj({ participantAOffer: offer, participantBOffer: offer });

export type TradeKind = 'Inbound' | 'Outbound' | 'Completed' | 'Inactive';
export type Trade = Infer<typeof trade>;
export type Thing = Infer<typeof thing>;
export type Offer = Infer<typeof offer>;

export function trades(http: Http) {
  return {
    /** One kind of your trades, newest first, without what is in them. */
    list: (kind: TradeKind, cursor: string | null, signal?: AbortSignal): Promise<PageOf<Trade>> =>
      http.get(url('trades', `/v1/trades/${kind}`, { limit: 25, sortOrder: 'Desc', cursor }), pageOf(trade), {
        ttl: MINUTE,
        signal,
      }),

    /** What each side gives. This never changes once a trade was sent. */
    async offers(tradeId: number, signal?: AbortSignal): Promise<Offer[]> {
      const { participantAOffer, participantBOffer } = await http.get(url('trades', `/v2/trades/${tradeId}`), details, {
        ttl: HOUR,
        signal,
      });
      return [participantAOffer, participantBOffer];
    },
  };
}
