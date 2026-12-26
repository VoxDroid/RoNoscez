import { afterEach, describe, expect, it } from 'vitest';
import { setWorth, worthOf } from '../../../src/core/worth.ts';
import { rewriteRobux, robux } from '../../../src/ui/robux.ts';
import { $, textOf } from '../../support/feature.ts';

afterEach(() => setWorth(null));

/** What a thousand Robux cost, in rupiah: a currency with long amounts. */
const rupiah = () => setWorth(worthOf('', 'auto', { code: 'IDR', robux: 1000, amount: 230_000 }));
const show = (element: HTMLElement) => document.body.replaceChildren(element);
const amount = () => textOf($('.rn-amount'));
const money = () => textOf(document.querySelector('.rn-worth'));
const hint = () => $('.rn-robux').title;

describe('an amount of Robux', () => {
  it('writes the "+" of a sum that is not whole right after the number, also once money is shown', () => {
    show(robux(1500, false, true));
    expect(amount()).toBe('Robux 1,500+');
    rupiah();
    rewriteRobux();
    expect(amount()).toBe('Robux 1,500+');
    expect(money()).toMatch(/^≈ Rp\s345,000$/);
    // A whole one has none, before and after.
    show(robux(1500));
    rewriteRobux();
    expect(amount()).toBe('Robux 1,500');
  });

  it('holds the "+" behind a negative sum, also where the text runs from right to left', () => {
    // Without the mark after it, the "+" would be written against the minus.
    show(robux(-879, false, true));
    expect(amount()).toBe('Robux -879+\u200e');
    rewriteRobux();
    expect(amount()).toBe('Robux -879+\u200e');
    // A whole sum has no "+" to hold.
    show(robux(-879));
    expect(amount()).toBe('Robux -879');
  });

  it('writes a long amount of money short, with all of it in the hint', () => {
    rupiah();
    show(robux(1_234_567));
    expect(money()).toMatch(/^≈ Rp\s284M$/);
    expect(hint()).toMatch(/≈ Rp\s283,950,410$/);
    // One that fits stays as it is.
    show(robux(40_000));
    expect(money()).toMatch(/^≈ Rp\s9,200,000$/);
  });
});
