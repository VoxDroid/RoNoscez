import { h } from '../core/dom.ts';
import { full, money, short } from '../core/format.ts';
import { t } from '../core/i18n.ts';
import { worth } from '../core/worth.ts';
import { icon } from './icons.ts';

/** An amount of Robux with its sign, and in words for screen readers. In money too, if somebody said what theirs cost. */
export function robux(amount: number, compact = false): HTMLElement {
  const cost = worth(amount, money);
  return h(
    'span',
    { class: 'rn-robux', title: [t('robuxAmount', full(amount)), cost && `≈ ${cost}`].filter(Boolean).join('\n') },
    icon('coin', 16),
    h('span', { class: 'rn-hidden' }, 'Robux '),
    compact ? short(amount) : full(amount),
    cost && !compact && h('small', { class: 'rn-worth' }, `≈ ${cost}`),
  );
}
