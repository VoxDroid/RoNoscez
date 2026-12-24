import { svg } from '../core/dom.ts';

/** How much there is to see: 0 is a slit, 1 is half open, 2 is wide open. */
export type Open = 0 | 1 | 2;

const PUPILS = [
  'M57 90V47a7 7 0 0 1 14 0V90Z',
  'M50 90V54a14 14 0 0 1 28 0V90Z',
  // Wide open, it is the n of the name.
  'M38 90V62a26 26 0 0 1 52 0V90H74V62a10 10 0 0 0-20 0V90Z',
] as const;

/** The mark of RoNoscez, with a pupil that says something. The words next to it say the same. */
export function eye(open: Open, size: number): SVGElement {
  return svg(
    'svg',
    { class: 'rn-eye', viewBox: '0 0 128 128', width: size, height: size, 'aria-hidden': 'true', 'data-open': open },
    [
      svg('path', { d: 'M0 64A64 64 0 0 1 64 0H128V64A64 64 0 0 1 64 128H0Z', class: 'rn-eye-lid' }),
      svg('circle', { cx: 64, cy: 64, r: 48, class: 'rn-eye-iris' }),
      svg('path', { d: PUPILS[open], class: 'rn-eye-pupil' }),
    ],
  );
}
