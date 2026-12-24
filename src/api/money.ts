import type { Http } from '../core/http.ts';
import { date, type Infer, num, obj, or, str } from '../core/schema.ts';
import { MINUTE, type PageOf, pageOf, url } from './shared.ts';

const purchase = obj({
  created: date,
  agent: or(obj({ name: str }), null),
  details: or(obj({ name: or(str, ''), type: or(str, ''), place: or(obj({ name: str, universeId: or(num, 0) }), null) }), {
    name: '',
    type: '',
    place: null,
  }),
  currency: obj({ amount: num }),
});

export type Purchase = Infer<typeof purchase>;

export function money(http: Http) {
  return {
    async balance(userId: number, signal?: AbortSignal): Promise<number> {
      const address = url('economy', `/v1/users/${userId}/currency`);
      return (await http.get(address, obj({ robux: num }), { ttl: MINUTE, signal })).robux;
    },

    /** Purchases, newest first. Amounts are negative because Robux left the account. */
    purchases(userId: number, cursor: string | null, signal?: AbortSignal): Promise<PageOf<Purchase>> {
      return http.get(
        url('apis', `/transaction-records/v1/users/${userId}/transactions`, {
          transactionType: 'Purchase',
          itemPricingType: 'PaidAndLimited',
          limit: 100,
          cursor,
        }),
        pageOf(purchase),
        { ttl: 5 * MINUTE, signal },
      );
    },
  };
}
