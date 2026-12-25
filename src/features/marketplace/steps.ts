import type { Worn } from '../../core/accessories.ts';

/** What changed at the same time, and whether that is on now: one hat, or all of an outfit. */
export type Change = readonly (readonly [thing: Worn, on: boolean])[];

/** How many steps there are to go back. */
const FAR = 50;

export const difference = (before: readonly Worn[], after: readonly Worn[]): Change => {
  const only = (these: readonly Worn[], those: readonly Worn[]) =>
    these.filter(({ id }) => !those.some((thing) => thing.id === id));
  return [
    ...only(after, before).map((thing) => [thing, true] as const),
    ...only(before, after).map((thing) => [thing, false] as const),
  ];
};

export const same = (one: Change, other: Change): boolean =>
  one.length === other.length && one.every(([thing, on]) => other.some(([{ id }, also]) => id === thing.id && also === on));

interface Place {
  steps: readonly Change[];
  /** How many of them are done. The ones after it were undone. */
  done: number;
}

/** What was put on and taken off, to go back and forth in. */
export class Steps {
  #now: Place = { steps: [], done: 0 };
  #kept = this.#now;

  get back(): Change | null {
    const last = this.#now.steps[this.#now.done - 1];
    return last ? last.map(([thing, on]) => [thing, !on]) : null;
  }

  get forth(): Change | null {
    return this.#now.steps[this.#now.done] ?? null;
  }

  add(change: Change): void {
    const steps = [...this.#now.steps.slice(0, this.#now.done), change].slice(-FAR);
    this.#now = { steps, done: steps.length };
  }

  move(by: 1 | -1): void {
    this.#now = { ...this.#now, done: this.#now.done + by };
  }

  /** What was done up to here did happen. */
  keep(): void {
    this.#kept = this.#now;
  }

  /** What was done since then did not happen, or not like that. */
  restore(): void {
    this.#now = this.#kept;
  }
}
