import { describe, expect, it } from 'vitest';
import { eye, type Open } from '../../../src/ui/eye.ts';
import { empty } from '../../../src/ui/layout.ts';
import { shelf } from '../../../src/ui/shelf.ts';
import { $, $$ } from '../../support/feature.ts';

describe('eye', () => {
  it('has a different pupil for each step, and is only a picture', () => {
    const eyes = ([0, 1, 2] satisfies Open[]).map((open) => eye(open, 20));
    expect(new Set(eyes.map((made) => $('.rn-eye-pupil', made).getAttribute('d'))).size).toBe(3);
    expect(eyes.map((made) => made.getAttribute('data-open'))).toEqual(['0', '1', '2']);
    expect(eyes[0]?.getAttribute('width')).toBe('20');
    expect(eyes[0]?.getAttribute('aria-hidden')).toBe('true');
  });

  it('is nearly closed where there is nothing to see', () => {
    expect($('.rn-eye', empty('Nothing')).getAttribute('data-open')).toBe('0');
  });
});

describe('shelf', () => {
  it('is one row for everything, with a place for each', () => {
    const header = document.createElement('div');
    const put = (node: Element, _: unknown, anchor: Element) => {
      anchor.append(node);
      return () => node.remove();
    };
    const first = shelf(put, header, 'one');
    const second = shelf(put, header);
    second.append('two');
    expect($$('.rn-shelf', header)).toHaveLength(1);
    expect($$('.rn-group', header)).toEqual([first, second]);
    expect(header.textContent).toBe('onetwo');
  });
});
