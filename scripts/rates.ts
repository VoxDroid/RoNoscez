/**
 * Writes src/core/rates.ts: what a dollar is in other currencies, for people
 * who want to see Robux in another one than Roblox charges them in. RoNoscez
 * asks nobody but Roblox while it runs, so the rates are as old as the version.
 *
 *   node scripts/rates.ts
 *
 * From https://github.com/fawazahmed0/exchange-api, which is in the public domain.
 */
import { writeFileSync } from 'node:fs';

const SOURCE = 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json';

/** The currencies that people pay Roblox in, and that a rate holds for longer than a few weeks. */
const CODES =
  'AED AUD BRL CAD CHF CLP CNY COP CZK DKK EGP EUR GBP GEL HKD HUF IDR ILS INR JPY KRW KWD KZT MAD MXN MYR NOK NZD PEN PHP PKR PLN QAR RON RUB SAR SEK SGD THB TRY TWD UAH USD VND ZAR'.split(
    ' ',
  );

const { date, usd } = (await (await fetch(SOURCE)).json()) as { date: string; usd: Record<string, number> };
const rates = CODES.map((code) => {
  const rate = usd[code.toLowerCase()];
  if (!rate || !(rate > 0)) throw new Error(`No rate for ${code}`);
  return `  ${code}: ${Number(rate.toPrecision(4))},`;
});
writeFileSync(
  'src/core/rates.ts',
  `/** Written by scripts/rates.ts before each version. */
export const RATES_DAY = '${date}';

/** What one US dollar is in each currency. */
export const RATES = {
${rates.join('\n')}
} as const satisfies Record<string, number>;
`,
);
console.log(`${rates.length} currencies of ${date}`);
