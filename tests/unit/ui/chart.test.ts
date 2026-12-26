import { describe, expect, it, vi } from 'vitest';
import { type ChartPoint, lineChart } from '../../../src/ui/chart.ts';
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
    (at) => `day ${at}`,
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

describe('lineChart', () => {
  it('draws the line, the area and the highest and lowest values', () => {
    const { figure, plot } = chart(points(10, 30, 20));
    expect(plot.getAttribute('role')).toBe('slider');
    expect(plot.getAttribute('aria-label')).toBe('Price history');
    expect([plot.getAttribute('aria-valuemin'), plot.getAttribute('aria-valuemax')]).toEqual(['1', '3']);
    expect(plot.getAttribute('tabindex')).toBe('0');
    expect($('svg', figure).getAttribute('aria-hidden')).toBe('true');
    expect($('.rn-chart-line', figure).getAttribute('d')).toBe('M1.0 176.0L360.0 24.0L719.0 100.0');
    expect($('.rn-chart-area', figure).getAttribute('d')).toBe('M1.0 176.0L360.0 24.0L719.0 100.0L719 200L1 200Z');
    expect(textOf($('.rn-chart-high', figure))).toBe('30 R$');
    expect(textOf($('.rn-chart-low', figure))).toBe('10 R$');
  });

  it('writes the first, the middle and the last date under the line', () => {
    const { figure } = chart(points(10, 30, 20));
    expect($$('.rn-chart-dates small', figure).map(textOf)).toEqual(['day 0', 'day 1', 'day 2']);
    expect($('.rn-chart-middle', figure).textContent).toBe('day 1');
    expect($$('.rn-chart-level', figure).map((line) => line.getAttribute('y1'))).toEqual(['24', '176']);
  });

  it.each([
    ['one date for one moment', [0, 0], ['day 0']],
    ['no middle that repeats an end', [0, 1], ['day 0', 'day 1']],
  ])('writes %s', (_, times, dates) => {
    const figure = lineChart(
      times.map((at) => ({ at, value: 1 })),
      'Price',
      () => '',
      String,
      // Whole days, as a date is written.
      (at) => `day ${Math.round(at)}`,
    );
    expect($$('.rn-chart-dates small', figure).map(textOf)).toEqual(dates);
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

  it('goes far with one key', () => {
    const { caption, key } = chart(points(...Array.from({ length: 100 }, (_, index) => index)));
    const at = (name: string) => {
      key(name);
      return caption.textContent;
    };
    expect(['PageDown', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End'].map(at)).toEqual([
      '69: 69',
      '39: 39',
      '69: 69',
      '68: 68',
      '69: 69',
      '0: 0',
      '99: 99',
    ]);
  });

  it('leaves other keys to the page', () => {
    const { caption, key } = chart(points(10, 30, 20));
    for (const name of ['Tab', 'a', 'Escape']) expect(key(name)).toBe(false);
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
    // One amount stands above it, and nothing below: there is no other.
    expect(dot.style.top).toBe('12%');
    expect($$('.rn-chart-high, .rn-chart-low', figure)).toHaveLength(1);
  });

  it('tells screen readers the point that is marked', () => {
    const { plot, key } = chart(points(10, 30, 20));
    const spoken = () => [plot.getAttribute('aria-valuenow'), plot.getAttribute('aria-valuetext')];
    expect(spoken()).toEqual(['3', '2: 20']);
    key('ArrowLeft');
    expect(spoken()).toEqual(['2', '1: 30']);
  });

  it('draws every point of a long series, so that each one is what it says', () => {
    const { figure, caption, key } = chart(points(...Array.from({ length: 360 }, (_, index) => index)));
    expect($('.rn-chart-line', figure).getAttribute('d')?.match(/[ML]/g)).toHaveLength(360);
    expect(caption.textContent).toBe('359: 359');
    key('ArrowLeft');
    expect(caption.textContent).toBe('358: 358');
  });

  it('writes hostile text as text', () => {
    const figure = lineChart(
      points(1, 2),
      HOSTILE,
      () => HOSTILE,
      () => HOSTILE,
      () => HOSTILE,
    );
    document.body.append(figure);
    expect($$('img', figure)).toEqual([]);
    expect($('figcaption', figure).textContent).toBe(HOSTILE);
    expect($('[role=slider]', figure).getAttribute('aria-label')).toBe(HOSTILE);
  });
});
