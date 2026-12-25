import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  askEditor,
  EDITOR_ANSWER,
  EDITOR_EVENT,
  isAccessory,
  KINDS,
  MORE_EVENT,
  MOST,
  tellEditor,
  WEAR_EVENT,
} from '../../../src/core/accessories.ts';

const NOBODY = { open: false, ids: null };
let gone = new AbortController();
const on = (name: string, listen: (event: CustomEvent<string>) => void) =>
  document.addEventListener(name, listen as EventListener, { signal: gone.signal });
const answer = (detail: unknown) => document.dispatchEvent(new CustomEvent(EDITOR_ANSWER, { detail }));

afterEach(() => {
  gone.abort();
  gone = new AbortController();
});

describe('accessories', () => {
  it('are ten kinds, and ten at most', () => {
    expect(MOST).toBe(10);
    expect(Object.values(KINDS).sort((a, b) => a - b)).toEqual([8, 41, 42, 43, 44, 45, 46, 47, 57, 58]);
    for (const id of Object.values(KINDS)) expect(isAccessory({ id: 1, assetType: { id } })).toBe(true);
    // A shirt, a jacket, a face and an animation.
    for (const id of [11, 67, 18, 48]) expect(isAccessory({ id: 1, assetType: { id } })).toBe(false);
  });

  it('are talked about with events that nothing else uses', () => {
    const names = [MORE_EVENT, EDITOR_EVENT, EDITOR_ANSWER, WEAR_EVENT];
    expect(new Set(names).size).toBe(4);
    for (const name of names) expect(name).toMatch(/^ronoscez:.+/);
  });
});

describe('the question to the editor', () => {
  it('has no answer when nobody listens', () => {
    expect(askEditor()).toEqual(NOBODY);
  });

  it('gives back what the editor says, and stops listening', () => {
    on(EDITOR_EVENT, () => answer('{"open":true,"ids":[4,5]}'));
    const off = vi.spyOn(document, 'removeEventListener');
    expect(askEditor()).toEqual({ open: true, ids: [4, 5] });
    expect(off).toHaveBeenCalledExactlyOnceWith(EDITOR_ANSWER, expect.any(Function));
  });

  it.each([
    ['nothing', undefined, NOBODY],
    ['broken text', '{', NOBODY],
    ['null', 'null', NOBODY],
    ['something else than yes', '{"open":"yes","ids":[1]}', { open: false, ids: [1] }],
    ['ids that are none', '{"open":true,"ids":[1,"2"]}', { open: true, ids: null }],
    ['no list', '{"open":true,"ids":7}', { open: true, ids: null }],
  ])('takes only what makes sense of %s', (_, detail, expected) => {
    on(EDITOR_EVENT, () => answer(detail));
    expect(askEditor()).toEqual(expected);
  });
});

describe('what the editor is told', () => {
  it('is which thing, and whether it is on', () => {
    const told: unknown[] = [];
    on(WEAR_EVENT, (event) => {
      told.push(JSON.parse(event.detail));
      if (told.length === 1) event.preventDefault();
    });
    expect(tellEditor(5, true)).toBe(true);
    expect(tellEditor(6, false)).toBe(false);
    expect(told).toEqual([
      { id: 5, on: true },
      { id: 6, on: false },
    ]);
  });
});
