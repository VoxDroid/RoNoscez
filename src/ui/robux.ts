import { fill, h } from '../core/dom.ts';
import { full, short } from '../core/format.ts';
import { t } from '../core/i18n.ts';
import { worth } from '../core/worth.ts';
import { icon } from './icons.ts';

/** Writes the amount, and in money too if somebody said what theirs cost. */
function write(element: HTMLElement, amount: number, compact: boolean, open: boolean): void {
  const cost = worth(amount);
  element.title = [t('robuxAmount', full(amount)), cost && `≈ ${cost}`].filter(Boolean).join('\n');
  // A long amount of money is cut where there is little room, and then looks like another one.
  const written = cost && cost.length > 13 ? worth(amount, true) : cost;
  // Right to left, a "+" after a negative number would go to its other side, onto the minus. The mark keeps it behind.
  const plus = open ? (amount < 0 ? '+\u200e' : '+') : '';
  fill(
    element,
    h(
      'span',
      { class: 'rn-amount' },
      icon('coin', 16),
      h('span', { class: 'rn-hidden' }, 'Robux '),
      (compact ? short(amount) : full(amount)) + plus,
    ),
    written && !compact && h('small', { class: 'rn-worth' }, `≈ ${written}`),
  );
}

/**
 * An amount of Robux with its sign, and in words for screen readers. `open` is for a sum of which not all was read:
 * it is at least that much, and says so with a "+" right after the number.
 */
export function robux(amount: number, compact = false, open = false): HTMLElement {
  const element = h('span', {
    class: 'rn-robux',
    'data-amount': String(amount),
    'data-compact': compact && '',
    'data-open': open && '',
  });
  write(element, amount, compact, open);
  return element;
}

/** Writes all amounts on the page again, after somebody said something else about what theirs cost. */
export function rewriteRobux(): void {
  for (const element of document.querySelectorAll<HTMLElement>('.rn-robux[data-amount]')) {
    const { amount, compact, open } = element.dataset;
    write(element, Number(amount), compact !== undefined, open !== undefined);
  }
}
