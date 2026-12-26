import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RATES } from '../../../src/core/rates.ts';
import { CURRENCIES, type Price, readRate, setWorth, whyWorth, worth, worthOf } from '../../../src/core/worth.ts';

afterEach(() => setWorth(null));

describe('what somebody paid for a thousand Robux', () => {
  it.each([
    ['₱699', { before: '₱', after: '', amount: 699, digits: 2 }],
    ['$9.99', { before: '$', after: '', amount: 9.99, digits: 2 }],
    ['9,99 €', { before: '', after: ' €', amount: 9.99, digits: 2 }],
    ['PHP 1,234.50', { before: 'PHP ', after: '', amount: 1234.5, digits: 2 }],
    ['1.234,5 kr', { before: '', after: ' kr', amount: 1234.5, digits: 2 }],
    ['1 234,50 zł', { before: '', after: ' zł', amount: 1234.5, digits: 2 }],
    ['¥1,500', { before: '¥', after: '', amount: 1500, digits: 0 }],
    ['Rp 160.000', { before: 'Rp ', after: '', amount: 160_000, digits: 0 }],
    ['1000', { before: '', after: '', amount: 1000, digits: 0 }],
    ['999', { before: '', after: '', amount: 999, digits: 2 }],
    ['$5 USD', { before: '$', after: ' USD', amount: 5, digits: 2 }],
    ['.99', { before: '', after: '', amount: 0.99, digits: 2 }],
    ['$.5', { before: '$', after: '', amount: 0.5, digits: 2 }],
    ['Rs.50', { before: 'Rs.', after: '', amount: 50, digits: 2 }],
    ['Fr.9.90', { before: 'Fr.', after: '', amount: 9.9, digits: 2 }],
    [',99 €', { before: '', after: ' €', amount: 0.99, digits: 2 }],
    ['KD 3.100', { before: 'KD ', after: '', amount: 3.1, digits: 2 }],
    ['1,250 BD', { before: '', after: ' BD', amount: 1.25, digits: 2 }],
    ['JD 1,234.567', { before: 'JD ', after: '', amount: 1234.567, digits: 2 }],
    // Letters around them make another word, which has two decimals like most.
    ['BDT 1,250', { before: 'BDT ', after: '', amount: 1250, digits: 0 }],
    ['AKD 3.100', { before: 'AKD ', after: '', amount: 3100, digits: 0 }],
    ['1.234', { before: '', after: '', amount: 1234, digits: 0 }],
    // Nothing before the point, or a lone zero, can only be followed by cents.
    ['0.125', { before: '', after: '', amount: 0.125, digits: 2 }],
    ['$.125', { before: '$', after: '', amount: 0.125, digits: 2 }],
    ['CHF 1’234.50', { before: 'CHF ', after: '', amount: 1234.5, digits: 2 }],
    ["1'500", { before: '', after: '', amount: 1500, digits: 0 }],
    ['٦٩٩ ج.م', { before: '', after: ' ج.م', amount: 699, digits: 2 }],
    ['۱٬۲۳۴٫۵', { before: '', after: '', amount: 1234.5, digits: 2 }],
    ['₹६९९', { before: '₹', after: '', amount: 699, digits: 2 }],
  ])('is read from "%s"', (text, rate) => {
    expect(readRate(text)).toEqual(rate);
  });

  it.each(['', '   ', 'free', '$', '0', '0.00', '€ -', '.,', '-5', '€ −5', '1e9', '2E+3'])('is nothing for "%s"', (text) => {
    expect(readRate(text)).toBeNull();
  });

  it('is never anything but a positive amount with text around it', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }), (text) => {
        const rate = readRate(text);
        if (!rate) return;
        expect(rate.amount).toBeGreaterThan(0);
        expect([0, 2]).toContain(rate.digits);
        expect(text.startsWith(rate.before)).toBe(true);
        expect(text.endsWith(rate.after)).toBe(true);
      }),
    );
  });
});

describe('what an amount of Robux is in money', () => {
  const PESOS: Price = { code: 'PHP', robux: 1000, amount: 680 };
  const own = (rate: string) => setWorth(worthOf(rate, 'auto', null));

  it.each([
    ['₱699', 1000, '₱699.00'],
    ['₱699', 250, '₱174.75'],
    ['$9.99', 1, '$0.01'],
    ['9.99 €', 25_000, '249.75 €'],
    ['¥1,500', 250, '¥375'],
    ['¥1,500', 1_000_000, '¥1,500,000'],
    // The sign belongs before the currency, and not between it and the number.
    ['₱700', -88, '-₱61.60'],
    ['9.99 €', -1000, '-9.99 €'],
  ])('at %s, %d Robux are %s', (rate, amount, text) => {
    own(rate);
    expect(worth(amount)).toBe(text);
    expect(whyWorth()).toBe('At the price you set in the settings of RoNoscez');
  });

  it('says nothing about no Robux, without a rate, or after the rate was taken back', () => {
    expect([worth(100), whyWorth()]).toEqual([null, '']);
    own('$10');
    expect(worth(0)).toBeNull();
    expect(worth(100)).toBe('$1.00');
    own('nonsense');
    expect([worth(100), whyWorth()]).toEqual([null, '']);
  });

  it('is what Roblox asks, in its currency, when nobody wrote a price down', () => {
    setWorth(worthOf('', 'auto', PESOS));
    expect([worth(95), worth(-1000), worth(1_000_000)]).toEqual(['₱64.60', '-₱680.00', '₱680,000.00']);
    expect(whyWorth()).toBe('Roblox asks ₱680.00 for 1,000 Robux');
  });

  it('takes the own price before that of Roblox', () => {
    setWorth(worthOf('€5', 'JPY', PESOS));
    expect(worth(1000)).toBe('€5.00');
  });

  it.each([
    ['the chosen currency', '9.99', 'USD', PESOS, '$9.99'],
    ['the chosen one without a price of Roblox', ' 1500 ', 'JPY', null, '¥1,500'],
    ['the one of Roblox when none is chosen', '9.99', 'auto', PESOS, '₱9.99'],
    ['no currency when none is known', '9.99', 'auto', null, '9.99'],
  ])('writes a bare number that somebody wrote down in %s', (_, own, currency, price, text) => {
    setWorth(worthOf(own, currency, price));
    expect(worth(1000)).toBe(text);
    expect(whyWorth()).toBe('At the price you set in the settings of RoNoscez');
  });

  it('writes a bare number with a currency like the other amounts of one', () => {
    setWorth(worthOf('1000', 'USD', null));
    expect([worth(-95), worth(2_000_000, true)]).toEqual(['-$95.00', '$2M']);
  });

  it('counts by the pack that there is', () => {
    setWorth(worthOf('', 'auto', { code: 'USD', robux: 500, amount: 4.99 }));
    expect([worth(1000), whyWorth()]).toEqual(['$9.98', 'Roblox asks $4.99 for 500 Robux']);
  });

  it('is in another currency at a rate that has a date', () => {
    setWorth(worthOf('', 'USD', PESOS));
    expect(worth(1000)).toBe(`$${((680 * RATES.USD) / RATES.PHP).toFixed(2)}`);
    expect(whyWorth()).toMatch(/^Roblox asks ₱680\.00 for 1,000 Robux\nAt the exchange rate of \w{3} \d+, \d{4}$/);
  });

  it.each([
    [95, '₱64.60', '$0.95'],
    [12_345, '₱8,395', '$123.45'],
    [314_777, '₱214K', '$3,148'],
    [-2_000_000, '-₱1.4M', '-$20K'],
  ])('writes %d Robux briefly as %s or %s', (robux, theirs, mine) => {
    setWorth(worthOf('', 'auto', PESOS));
    expect(worth(robux, true)).toBe(theirs);
    own('$10');
    expect(worth(robux, true)).toBe(mine);
  });

  it('writes thousands in full where a language has no short form for them', () => {
    vi.stubGlobal('chrome', {
      ...chrome,
      i18n: { ...chrome.i18n, getUILanguage: () => 'de', getMessage: (key: string) => (key === 'language' ? 'de' : '') },
    });
    setWorth(worthOf('', 'auto', PESOS));
    expect(worth(314_777, true)).toBe('214.048\u00a0₱');
    expect(worth(9_000_000_000, true)).toBe('6,1\u00a0Mrd.\u00a0₱');
  });

  it('has no cents for a price of many thousands, also when they were written down', () => {
    own('Rp 169.000,00');
    expect([worth(95), worth(1000)]).toEqual(['Rp 16,055', 'Rp 169,000']);
  });

  it('has no cents where nobody uses them, or where a thousand Robux are very much', () => {
    setWorth(worthOf('', 'JPY', PESOS));
    expect(worth(1000)).toMatch(/^¥[\d,]+$/);
    setWorth(worthOf('', 'auto', { code: 'IDR', robux: 1000, amount: 169_000 }));
    expect(worth(95)).toBe('Rp\u00a016,055');
  });

  it.each([
    ['a currency without a rate that Roblox asks in', 'EUR', 'XAU'],
    ['a currency that nobody knows', 'XYZ', 'PHP'],
    ['the same currency', 'PHP', 'PHP'],
  ])('stays in the currency of Roblox for %s', (_, wanted, code) => {
    setWorth(worthOf('', wanted, { ...PESOS, code }));
    expect(whyWorth()).not.toContain('exchange');
    expect(worth(1000)).toContain('680');
  });

  it('knows a rate and a name for every currency that can be chosen', () => {
    const names = new Intl.DisplayNames('en', { type: 'currency' });
    for (const code of CURRENCIES) {
      expect(RATES[code]).toBeGreaterThan(0);
      expect(names.of(code)).not.toBe(code);
    }
    expect(CURRENCIES.length).toBeGreaterThan(40);
  });
});
