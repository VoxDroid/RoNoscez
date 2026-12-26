import { fill, h } from '../core/dom.ts';
import { full, short } from '../core/format.ts';
import { t } from '../core/i18n.ts';
import { worth } from '../core/worth.ts';
import { icon } from './icons.ts';

/** Writes the amount, and in money too if somebody said what theirs cost. */
function write(element: HTMLElement, amount: number, compact: boolean): void {
  const cost = worth(amount);
  element.title = [t('robuxAmount', full(amount)), cost && `≈ ${cost}`].filter(Boolean).join('\n');
  fill(
    element,
    h(
      'span',
      { class: 'rn-amount' },
      icon('coin', 16),
      h('span', { class: 'rn-hidden' }, 'Robux '),
      compact ? short(amount) : full(amount),
    ),
    cost && !compact && h('small', { class: 'rn-worth' }, `≈ ${cost}`),
  );
}

/** An amount of Robux with its sign, and in words for screen readers. */
export function robux(amount: number, compact = false): HTMLElement {
  const element = h('span', { class: 'rn-robux', 'data-amount': String(amount), 'data-compact': compact && '' });
  write(element, amount, compact);
  return element;
}

/** Writes all amounts on the page again, after somebody said something else about what theirs cost. */
export function rewriteRobux(): void {
  for (const element of document.querySelectorAll<HTMLElement>('.rn-robux[data-amount]'))
    write(element, Number(element.dataset['amount']), element.dataset['compact'] !== undefined);
}
