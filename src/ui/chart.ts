import { h, svg } from '../core/dom.ts';

export interface ChartPoint {
  /** Position in time, as epoch milliseconds. */
  at: number;
  value: number;
}

const WIDTH = 720;
const HEIGHT = 200;
const SIDE = 1;
/** Room above and below the line for the values of the highest and lowest points. */
const PAD = 24;

/**
 * A line with a soft area under it. Pointer and arrow keys move a marker, and
 * `describe` puts the marked point into words. `scale` writes the highest and
 * the lowest value, and `date` the times under the line.
 */
export function lineChart(
  points: readonly ChartPoint[],
  label: string,
  describe: (point: ChartPoint) => string,
  scale: (value: number) => string,
  date: (at: number) => string,
): HTMLElement {
  const first = points[0] as ChartPoint;
  const last = (points[points.length - 1] as ChartPoint).at;
  const span = last - first.at || 1;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A price that never changed is one line with one amount, and not at the bottom of something.
  const flat = high === low;
  const range = high - low;
  const x = (point: ChartPoint) => SIDE + ((point.at - first.at) / span) * (WIDTH - SIDE * 2);
  const y = (point: ChartPoint) => (flat ? PAD : HEIGHT - PAD - ((point.value - low) / range) * (HEIGHT - PAD * 2));

  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(point).toFixed(1)} ${y(point).toFixed(1)}`).join('');
  const area = `${line}L${WIDTH - SIDE} ${HEIGHT}L${SIDE} ${HEIGHT}Z`;
  const [start, end] = [date(first.at), date(last)];
  // The line is true to time, so the middle of the width is the middle of the period.
  const middle = date((first.at + last) / 2);
  // Where a value is, to read the others against.
  const level = (at: number) => svg('line', { class: 'rn-chart-level', x1: 0, x2: WIDTH, y1: at, y2: at });
  const guide = svg('line', { class: 'rn-chart-guide', y1: 0, y2: HEIGHT });
  const caption = h('figcaption');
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
    plot.setAttribute('aria-valuenow', String(marked + 1));
    plot.setAttribute('aria-valuetext', describe(point));
  };

  const plot = h(
    'div',
    {
      class: 'rn-chart-plot',
      tabindex: 0,
      // A line that is read point by point is what screen readers know as a slider.
      role: 'slider',
      'aria-label': label,
      'aria-valuemin': 1,
      'aria-valuemax': points.length,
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
        const month = 30;
        const to = {
          ArrowLeft: marked - 1,
          ArrowDown: marked - 1,
          ArrowRight: marked + 1,
          ArrowUp: marked + 1,
          PageDown: marked - month,
          PageUp: marked + month,
          Home: 0,
          End: points.length - 1,
        }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        mark(to);
      },
    },
    svg(
      'svg',
      { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      level(PAD),
      !flat && level(HEIGHT - PAD),
      svg('path', { class: 'rn-chart-area', d: area }),
      svg('path', { class: 'rn-chart-line', d: line }),
      guide,
    ),
    dot,
    h('small', { class: 'rn-chart-high' }, scale(high)),
    !flat && h('small', { class: 'rn-chart-low' }, scale(low)),
  );
  mark(marked);
  const dates = h(
    'div',
    { class: 'rn-chart-dates', 'aria-hidden': 'true' },
    h('small', {}, start),
    middle !== start && middle !== end && h('small', { class: 'rn-chart-middle' }, middle),
    end !== start && h('small', {}, end),
  );
  return h('figure', { class: 'rn-chart' }, caption, plot, dates);
}
