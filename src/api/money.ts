import type { Http } from '../core/http.ts';
import { bool, date, type Infer, num, obj, or, str } from '../core/schema.ts';
import { MINUTE, type PageOf, pageOf, url } from './shared.ts';

const purchase = obj({
  created: date,
  agent: or(obj({ name: str }), null),
  details: or(
    obj({
      id: or(num, 0),
      name: or(str, ''),
      type: or(str, ''),
      place: or(obj({ name: str, universeId: or(num, 0) }), null),
      /** Who is on the other side of a transfer. The agent of those is always Roblox. */
      counterPartyName: or(str, ''),
    }),
    {
      id: 0,
      name: '',
      type: '',
      place: null,
      counterPartyName: '',
    },
  ),
  /** Robux, or Tickets a long time ago. */
  currency: obj({ amount: num, type: or(str, 'Robux') }),
  isPending: or(bool, false),
});

const has = or(bool, false);
const kinds = obj({
  HasPurchase: has,
  HasSale: has,
  HasAffiliateSale: has,
  HasGroupPayout: has,
  HasCurrencyPurchase: has,
  HasTradeRobux: has,
  HasPremiumStipend: has,
  HasTransfer: has,
});

type KindFlag = keyof Infer<typeof kinds>;
export type TransactionKind = KindFlag extends `Has${infer Kind}` ? Kind : never;
export type Purchase = Infer<typeof purchase>;
export type Transaction = Purchase;

/** The other side of a transfer, where that of everything else is. */
const plain = (page: PageOf<Purchase>): PageOf<Transaction> => ({
  ...page,
  data: page.data.map((entry) => {
    const { counterPartyName: name } = entry.details;
    return name ? { ...entry, agent: { name }, details: { ...entry.details, type: 'Transfer' } } : entry;
  }),
});

export function money(http: Http) {
  return {
    async balance(userId: number, signal?: AbortSignal): Promise<number> {
      const address = url('economy', `/v1/users/${userId}/currency`);
      return (await http.get(address, obj({ robux: num }), { ttl: MINUTE, signal })).robux;
    },

    /** The kinds of transactions that an account has any of. */
    async kinds(userId: number, signal?: AbortSignal): Promise<TransactionKind[]> {
      const address = url('apis', `/transaction-records/v1/users/${userId}/transaction-types`);
      const found = await http.get(address, kinds, { ttl: 5 * MINUTE, signal });
      return (Object.keys(found) as KindFlag[]).filter((flag) => found[flag]).map((flag) => flag.slice(3) as TransactionKind);
    },

    /** One kind of transactions, newest first. */
    async transactions(
      userId: number,
      transactionType: TransactionKind,
      cursor: string | null,
      signal?: AbortSignal,
    ): Promise<PageOf<Transaction>> {
      const address = url('apis', `/transaction-records/v1/users/${userId}/transactions`, {
        // It has two names at Roblox.
        transactionType: transactionType === 'Transfer' ? 'CurrencyTransfer' : transactionType,
        limit: 100,
        cursor,
      });
      return plain(await http.get(address, pageOf(purchase), { ttl: MINUTE, signal }));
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
