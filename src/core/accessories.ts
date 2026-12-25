/** Roblox takes this many accessories in total. Its own editor stops at three hats and one of everything else. */
export const MOST = 10;

/** The accessories that count towards the ten, with the numbers that Roblox has for them. */
export const KINDS = {
  Hat: 8,
  Hair: 41,
  Face: 42,
  Ear: 57,
  Eye: 58,
  Neck: 43,
  Shoulder: 44,
  Front: 45,
  Back: 46,
  Waist: 47,
} as const;

const ACCESSORIES: ReadonlySet<number> = new Set(Object.values(KINDS));
export const isAccessory = (type: number): boolean => ACCESSORIES.has(type);

/** Asks whether more than Roblox's limits is wanted: somebody has to say so each time. */
export const MORE_EVENT = 'ronoscez:wear-more';
/** Asks what Roblox's editor has on, which is answered with `EDITOR_ANSWER` before the question returns. */
export const EDITOR_EVENT = 'ronoscez:editor';
export const EDITOR_ANSWER = 'ronoscez:editor-answer';
/** Asks Roblox's editor to put things on (true) or take them off (false), all at once. */
export const WEAR_EVENT = 'ronoscez:wear';
/** Says that one of those was done, or given up. */
export const DONE_EVENT = 'ronoscez:wear-done';

export interface Worn {
  id: number;
  name: string;
  type: number;
}

export interface Editor {
  /** Whether it was seen to go past Roblox's limits, or would have if it had to. */
  open: boolean;
  /** What it has on, or null when that cannot be read. */
  worn: Worn[] | null;
  /** Whether Roblox is saving. What it has on may still change back. */
  busy: boolean;
  /** What it still has to put on (true) or take off (false). */
  waiting: ReadonlyMap<number, boolean>;
}

const isWorn = (value: unknown): value is Worn => {
  const { id, name, type } = (value ?? {}) as Record<string, unknown>;
  return Number.isSafeInteger(id) && typeof name === 'string' && Number.isSafeInteger(type);
};
export type Step = readonly [id: number, on: boolean];
export const isStep = (value: unknown): value is Step =>
  Array.isArray(value) && Number.isSafeInteger(value[0]) && typeof value[1] === 'boolean';

/** What the script in the page (editor.ts) knows about Roblox's editor. */
export function askEditor(): Editor {
  let answer: Editor = { open: false, worn: null, busy: false, waiting: new Map() };
  const listen = (event: Event) => {
    try {
      // Any script of the page can answer, so this may be anything.
      const { open, worn, busy, waiting } = JSON.parse(String((event as CustomEvent<unknown>).detail)) as Record<string, unknown>;
      answer = {
        open: open === true,
        worn: Array.isArray(worn) && worn.every(isWorn) ? worn : null,
        busy: busy === true,
        waiting: new Map(Array.isArray(waiting) ? waiting.filter(isStep) : []),
      };
    } catch {
      // Then it is as if nobody had answered.
    }
  };
  document.addEventListener(EDITOR_ANSWER, listen);
  document.dispatchEvent(new CustomEvent(EDITOR_EVENT));
  document.removeEventListener(EDITOR_ANSWER, listen);
  return answer;
}

/** Asks Roblox's editor to put things on or take them off, which it then saves in one go. */
export function tellEditor(steps: readonly Step[]): void {
  document.dispatchEvent(new CustomEvent(WEAR_EVENT, { detail: JSON.stringify(steps) }));
}
