import { describe, expect, it, vi } from 'vitest';
import { $, $$, textOf } from '../../support/feature.ts';

describe('the options script', () => {
  it('draws the settings into the body as soon as it loads', async () => {
    vi.resetModules();
    await import('../../../src/options/main.ts');
    await vi.waitFor(() => expect(textOf($('main h2'))).toBe('Experiences'));
    expect($('nav').parentElement?.parentElement).toBe(document.body);
    expect($$('nav a')).toHaveLength(8);
  });
});
