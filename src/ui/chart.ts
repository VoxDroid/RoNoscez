import { h, svg } from '../core/dom.ts';

export interface ChartPoint {
  /** Position in time, as epoch milliseconds. */
  at: number;
  value: number;
}

const WIDTH = 720;
const HEIGHT = 200;
const SIDE = 1;
const PAD = 8;

/** Keeps the shape of a long series but never draws more points than pixels. */
export function thin(points: readonly ChartPoint[], limit: number): ChartPoint[] {
  if (points.length <= limit) return [...points];
  // Multiplied first, because a rounded step could stop just short of the last point.
  const start = (index: number) => Math.floor((index * points.length) / limit);
  return Array.from({ length: limit }, (_, index) => {
    const group = points.slice(start(index), start(index + 1));
    const middle = group[group.length >> 1] as ChartPoint;
    return { at: middle.at, value: group.reduce((sum, point) => sum + point.value, 0) / group.length };
  });
}

/**
 * A line with a soft area under it. Pointer and arrow keys move a marker, and
 * `describe` puts the marked point into words. `scale` writes the highest and
 * the lowest value.
 */
export function lineChart(
  source: readonly ChartPoint[],
  label: string,
  describe: (point: ChartPoint) => string,
  scale: (value: number) => string,
): HTMLElement {
  const points = thin(source, 180);
  const first = points[0] as ChartPoint;
  const span = (points[points.length - 1] as ChartPoint).at - first.at || 1;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const range = high - low || 1;
  const x = (point: ChartPoint) => SIDE + ((point.at - first.at) / span) * (WIDTH - SIDE * 2);
  const y = (point: ChartPoint) => HEIGHT - PAD - ((point.value - low) / range) * (HEIGHT - PAD * 2);

  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(point).toFixed(1)} ${y(point).toFixed(1)}`).join('');
  const area = `${line}L${WIDTH - SIDE} ${HEIGHT}L${SIDE} ${HEIGHT}Z`;
  const guide = svg('line', { class: 'rn-chart-guide', y1: 0, y2: HEIGHT });
  const caption = h('figcaption', { 'aria-live': 'polite' });
  const dot = h('span', { class: 'rn-chart-dot' });

  let marked = points.length - 1;
  const mark = (index: number) => {
    marked = Math.max(0, Math.min(points.length - 1, index));
    const point = points[marked] as ChartPoint;
    guide.setAttribute('x1', String(x(point)));
    guide.setAttribute('x2', String(x(point)));
    dot.style.left = `${(x(point) / WIDTH) * 100}%`;
    dot.style.top = `${(y(point) / HEIGHT) * 100}%`;
    caption.textContent = describe(point);
  };

  const plot = h(
    'div',
    {
      class: 'rn-chart-plot',
      tabindex: 0,
      role: 'img',
      'aria-label': label,
      onPointermove: (event: PointerEvent) => {
        const box = plot.getBoundingClientRect();
        const at = first.at + ((event.clientX - box.left) / box.width) * span;
        let nearest = 0;
        points.forEach((point, index) => {
          if (Math.abs(point.at - at) < Math.abs((points[nearest] as ChartPoint).at - at)) nearest = index;
        });
        mark(nearest);
      },
      onPointerleave: () => mark(points.length - 1),
      onKeydown: (event: KeyboardEvent) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        mark(marked + step);
      },
    },
    svg(
      'svg',
      { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      svg('path', { class: 'rn-chart-area', d: area }),
      svg('path', { class: 'rn-chart-line', d: line }),
      guide,
    ),
    dot,
    h('small', { class: 'rn-chart-high' }, scale(high)),
    h('small', { class: 'rn-chart-low' }, scale(low)),
  );
  mark(marked);
  return h('figure', { class: 'rn-chart' }, caption, plot);
}
