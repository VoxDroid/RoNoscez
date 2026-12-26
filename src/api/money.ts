import type { Http } from '../core/http.ts';
import { bool, date, type Infer, num, obj, or, type Parser, some, str } from '../core/schema.ts';
import type { Price } from '../core/worth.ts';
import { HOUR, MINUTE, type PageOf, pageOf, url } from './shared.ts';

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

/** Roblox writes whole numbers as text here. */
const count: Parser<number> = (value, path) => num(typeof value === 'string' && value ? Number(value) : value, path);
const packs = obj({
  sections: some(
    obj({
      products: some(
        obj({
          productId: or(str, ''),
          robuxAmount: count,
          price: obj({ amount: obj({ currencyCode: str, units: or(count, 0), nanos: or(num, 0) }) }),
        }),
      ),
    }),
  ),
});

/** Where the page that sells Robux keeps what it sells. */
export const PACKS = 'data-buy-robux-page';

export interface Pack extends Price {
  id: string;
}

/** Every pack that the page sells, with its price. */
export function packsOf(text: string): Pack[] {
  let found: Infer<typeof packs>;
  try {
    found = packs(JSON.parse(text));
  } catch {
    return [];
  }
  return found.sections
    .flatMap(({ products }) => products)
    .map(({ productId, robuxAmount, price: { amount } }) => ({
      id: productId,
      code: amount.currencyCode,
      robux: robuxAmount,
      amount: amount.units + amount.nanos / 1e9,
    }))
    .filter(({ code, robux, amount }) => /^[A-Z]{3}$/.test(code) && robux > 0 && amount > 0);
}

/**
 * What Robux cost somebody, from what the page that sells them says about its
 * packs. The one closest to 1,000 Robux stands for all of them.
 */
export function priceOfPacks(text: string): Price | null {
  const distance = ({ robux }: Price) => Math.abs(Math.log(robux / 1000));
  const [closest] = packsOf(text).sort((a, b) => distance(a) - distance(b));
  return closest ? { code: closest.code, robux: closest.robux, amount: closest.amount } : null;
}

export function money(http: Http) {
  return {
    /** What Roblox asks for Robux where somebody lives, in their currency. */
    async price(signal?: AbortSignal): Promise<Price | null> {
      const page = await http.get(url('www', '/upgrades/robux'), str, { ttl: HOUR, signal, as: 'text' });
      const holder = new DOMParser().parseFromString(page, 'text/html').querySelector(`[${PACKS}]`);
      return priceOfPacks(holder?.getAttribute(PACKS) ?? '');
    },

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
