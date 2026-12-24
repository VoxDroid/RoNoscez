import { describe, expect, it, vi } from 'vitest';
import { type ChartPoint, lineChart, thin } from '../../../src/ui/chart.ts';
import { $, $$, textOf } from '../../support/feature.ts';

const points = (...values: number[]): ChartPoint[] => values.map((value, at) => ({ at, value }));

const HOSTILE = '<img src=x onerror=alert(1)>';

/** A chart in the page, with a plot that is as wide as its drawing. */
function chart(source: ChartPoint[], label = 'Price history') {
  const figure = lineChart(
    source,
    label,
    (point) => `${point.at}: ${point.value}`,
    (value) => `${value} R$`,
  );
  document.body.append(figure);
  const plot = $('.rn-chart-plot', figure);
  vi.spyOn(plot, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 0, 720, 200));
  const caption = $('figcaption', figure);
  const dot = $('.rn-chart-dot', figure);
  const key = (name: string) => {
    const event = new KeyboardEvent('keydown', { key: name, cancelable: true });
    plot.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const move = (clientX: number) => plot.dispatchEvent(new PointerEvent('pointermove', { clientX }));
  return { figure, plot, caption, dot, key, move };
}

describe('thin', () => {
  it('keeps a short series as it is, in a copy', () => {
    const source = points(1, 2, 3);
    const result = thin(source, 3);
    expect(result).toEqual(source);
    expect(result).not.toBe(source);
  });

  it('keeps an empty series empty', () => {
    expect(thin([], 180)).toEqual([]);
  });

  it('averages each group and takes the time of its middle', () => {
    expect(thin(points(10, 20, 30, 50, 100, 300), 3)).toEqual([
      { at: 1, value: 15 },
      { at: 3, value: 40 },
      { at: 5, value: 200 },
    ]);
  });

  it('handles groups of unequal size', () => {
    expect(thin(points(1, 2, 3, 4, 5), 2)).toEqual([
      { at: 1, value: 1.5 },
      { at: 3, value: 4 },
    ]);
  });

  // With 185 points and room for 180, 180 * (185 / 180) is just under 185 in
  // floating point, so the last group stops one short.
  it('never leaves out the newest point', () => {
    const source = points(...Array.from({ length: 185 }, (_, index) => (index === 184 ? 1000 : 0)));
    const result = thin(source, 180);
    expect(result).toHaveLength(180);
    expect(Math.max(...result.map((point) => point.value))).toBeGreaterThan(0);
  });
});

describe('lineChart', () => {
  it('draws the line, the area and the highest and lowest values', () => {
    const { figure, plot, caption } = chart(points(10, 30, 20));
    expect(plot.getAttribute('role')).toBe('img');
    expect(plot.getAttribute('aria-label')).toBe('Price history');
    expect(plot.getAttribute('tabindex')).toBe('0');
    expect(caption.getAttribute('aria-live')).toBe('polite');
    expect($('svg', figure).getAttribute('aria-hidden')).toBe('true');
    expect($('.rn-chart-line', figure).getAttribute('d')).toBe('M1.0 192.0L360.0 8.0L719.0 100.0');
    expect($('.rn-chart-area', figure).getAttribute('d')).toBe('M1.0 192.0L360.0 8.0L719.0 100.0L719 200L1 200Z');
    expect(textOf($('.rn-chart-high', figure))).toBe('30 R$');
    expect(textOf($('.rn-chart-low', figure))).toBe('10 R$');
  });

  it('starts at the newest point', () => {
    const { caption, dot, figure } = chart(points(10, 30, 20));
    expect(caption.textContent).toBe('2: 20');
    expect(dot.style.left).toBe(`${(719 / 720) * 100}%`);
    expect(dot.style.top).toBe('50%');
    expect($('.rn-chart-guide', figure).getAttribute('x1')).toBe('719');
    expect($('.rn-chart-guide', figure).getAttribute('x2')).toBe('719');
  });

  it('moves the marker with the arrow keys and stops at both ends', () => {
    const { caption, key } = chart(points(10, 30, 20));
    expect(key('ArrowRight')).toBe(true);
    expect(caption.textContent).toBe('2: 20');
    expect(key('ArrowLeft')).toBe(true);
    expect(caption.textContent).toBe('1: 30');
    key('ArrowLeft');
    key('ArrowLeft');
    key('ArrowLeft');
    expect(caption.textContent).toBe('0: 10');
    key('ArrowRight');
    expect(caption.textContent).toBe('1: 30');
  });

  it('leaves other keys to the page', () => {
    const { caption, key } = chart(points(10, 30, 20));
    for (const name of ['Tab', 'ArrowDown', 'a', 'Escape']) expect(key(name)).toBe(false);
    expect(caption.textContent).toBe('2: 20');
  });

  it('marks the point nearest to the pointer, and the newest one after it leaves', () => {
    const { caption, move, plot } = chart(points(10, 30, 20));
    move(100);
    expect(caption.textContent).toBe('0: 10');
    move(100 + 500);
    expect(caption.textContent).toBe('1: 30');
    move(100 + 720);
    expect(caption.textContent).toBe('2: 20');
    move(-5000);
    expect(caption.textContent).toBe('0: 10');
    plot.dispatchEvent(new PointerEvent('pointerleave'));
    expect(caption.textContent).toBe('2: 20');
  });

  it.each([
    ['a single point', points(5)],
    ['a flat series', points(5, 5, 5)],
    ['points at one moment', [1, 1].map((at) => ({ at, value: 5 }))],
  ])('draws %s without broken numbers', (_, source) => {
    const { figure, dot } = chart(source);
    expect($('.rn-chart-line', figure).getAttribute('d')).not.toMatch(/NaN|Infinity/);
    expect(dot.style.left).toMatch(/^\d/);
    expect(dot.style.top).toBe('96%');
  });

  it('draws no more than 180 points of a long series', () => {
    const { figure, caption, key } = chart(points(...Array.from({ length: 360 }, (_, index) => index)));
    expect($('.rn-chart-line', figure).getAttribute('d')?.match(/[ML]/g)).toHaveLength(180);
    expect(caption.textContent).toBe('359: 358.5');
    key('ArrowLeft');
    expect(caption.textContent).toBe('357: 356.5');
  });

  it('writes hostile text as text', () => {
    const figure = lineChart(
      points(1, 2),
      HOSTILE,
      () => HOSTILE,
      () => HOSTILE,
    );
    document.body.append(figure);
    expect($$('img', figure)).toEqual([]);
    expect($('figcaption', figure).textContent).toBe(HOSTILE);
    expect($('[role=img]', figure).getAttribute('aria-label')).toBe(HOSTILE);
  });
});
