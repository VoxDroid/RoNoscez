import * as fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { money } from '../../../src/core/format.ts';
import { readRate, setRate, worth } from '../../../src/core/worth.ts';

afterEach(() => setRate(''));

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

  it.each(['', '   ', 'free', '$', '0', '0.00', '€ -', '.,'])('is nothing for "%s"', (text) => {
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
    setRate(rate);
    expect(worth(amount, money)).toBe(text);
  });

  it('says nothing about no Robux, without a rate, or after the rate was taken back', () => {
    expect(worth(100, money)).toBeNull();
    setRate('$10');
    expect(worth(0, money)).toBeNull();
    expect(worth(100, money)).toBe('$1.00');
    setRate('nonsense');
    expect(worth(100, money)).toBeNull();
  });
});
