import { h } from '../core/dom.ts';
import { full, short } from '../core/format.ts';
import { t } from '../core/i18n.ts';
import { icon } from './icons.ts';

/** An amount of Robux with its sign, and in words for screen readers. */
export function robux(amount: number, compact = false): HTMLElement {
  return h(
    'span',
    { class: 'rn-robux', title: t('robuxAmount', full(amount)) },
    icon('coin', 16),
    h('span', { class: 'rn-hidden' }, 'Robux '),
    compact ? short(amount) : full(amount),
  );
}
