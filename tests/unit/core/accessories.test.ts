import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  askEditor,
  DONE_EVENT,
  EDITOR_ANSWER,
  EDITOR_EVENT,
  isAccessory,
  KINDS,
  MORE_EVENT,
  MOST,
  tellEditor,
  WEAR_EVENT,
} from '../../../src/core/accessories.ts';

const NOBODY = { open: false, worn: null, busy: false, waiting: new Map() };
const HAT = { id: 4, name: 'Hat', type: 8 };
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
    for (const id of Object.values(KINDS)) expect(isAccessory(id)).toBe(true);
    // A shirt, a jacket, a face and an animation.
    for (const id of [11, 67, 18, 48]) expect(isAccessory(id)).toBe(false);
  });

  it('are talked about with events that nothing else uses', () => {
    const names = [MORE_EVENT, EDITOR_EVENT, EDITOR_ANSWER, WEAR_EVENT, DONE_EVENT];
    expect(new Set(names).size).toBe(5);
    for (const name of names) expect(name).toMatch(/^ronoscez:.+/);
  });
});

describe('the question to the editor', () => {
  it('has no answer when nobody listens', () => {
    expect(askEditor()).toEqual(NOBODY);
  });

  it('gives back what the editor says, and stops listening', () => {
    on(EDITOR_EVENT, () =>
      answer(
        JSON.stringify({
          open: true,
          worn: [HAT],
          busy: true,
          waiting: [
            [4, false],
            [5, true],
          ],
        }),
      ),
    );
    const off = vi.spyOn(document, 'removeEventListener');
    expect(askEditor()).toEqual({
      open: true,
      worn: [HAT],
      busy: true,
      waiting: new Map([
        [4, false],
        [5, true],
      ]),
    });
    expect(off).toHaveBeenCalledExactlyOnceWith(EDITOR_ANSWER, expect.any(Function));
  });

  it.each([
    ['nothing', undefined, NOBODY],
    ['broken text', '{', NOBODY],
    ['null', 'null', NOBODY],
    ['something else than yes', '{"open":"yes","busy":1}', NOBODY],
    ['things that are none', '{"worn":[{"id":4,"name":"Hat","type":8},null]}', NOBODY],
    ['an odd id', '{"worn":[{"id":"4","name":"Hat","type":8}]}', NOBODY],
    ['an odd name', '{"worn":[{"id":4,"type":8}]}', NOBODY],
    ['an odd kind', '{"worn":[{"id":4,"name":"Hat","type":"8"}]}', NOBODY],
    ['no list', '{"worn":7,"waiting":7}', NOBODY],
    ['odd wishes', '{"waiting":[1,["2",true],[3,"yes"],[4,true]]}', { ...NOBODY, waiting: new Map([[4, true]]) }],
  ])('takes only what makes sense of %s', (_, detail, expected) => {
    on(EDITOR_EVENT, () => answer(detail));
    expect(askEditor()).toEqual(expected);
  });
});

describe('what the editor is told', () => {
  it('is which things, and whether they are on', () => {
    const told: unknown[] = [];
    on(WEAR_EVENT, (event) => told.push(JSON.parse(event.detail)));
    tellEditor([
      [5, true],
      [6, false],
    ]);
    expect(told).toEqual([
      [
        [5, true],
        [6, false],
      ],
    ]);
  });
});
