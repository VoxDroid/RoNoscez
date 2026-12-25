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
export type Kind = keyof typeof KINDS;

export interface Thing {
  id: number;
  assetType: { id: number };
}

export const isAccessory = ({ assetType }: Thing): boolean => (Object.values(KINDS) as number[]).includes(assetType.id);

/** Asks whether more than Roblox's limits is wanted: somebody has to say so each time. */
export const MORE_EVENT = 'ronoscez:wear-more';
/** Asks what Roblox's editor has on, which is answered with `EDITOR_ANSWER` before the question returns. */
export const EDITOR_EVENT = 'ronoscez:editor';
export const EDITOR_ANSWER = 'ronoscez:editor-answer';
/** Tells Roblox's editor about something that was put on or taken off. */
export const WEAR_EVENT = 'ronoscez:wear';

export interface Editor {
  /** Whether it was seen to go past Roblox's limits, or would have if it had to. */
  open: boolean;
  /** What it has on, or null when that cannot be read. */
  ids: number[] | null;
}

/** What the script in the page (editor.ts) knows about Roblox's editor. */
export function askEditor(): Editor {
  let answer: Editor = { open: false, ids: null };
  const listen = (event: Event) => {
    try {
      // Any script of the page can answer, so this may be anything.
      const { open, ids } = JSON.parse(String((event as CustomEvent<unknown>).detail)) as Record<string, unknown>;
      answer = { open: open === true, ids: Array.isArray(ids) && ids.every(Number.isSafeInteger) ? ids : null };
    } catch {
      // Then it is as if nobody had answered.
    }
  };
  document.addEventListener(EDITOR_ANSWER, listen);
  document.dispatchEvent(new CustomEvent(EDITOR_EVENT));
  document.removeEventListener(EDITOR_ANSWER, listen);
  return answer;
}

/** Whether Roblox's editor took notice. If not, only loading the page again helps. */
export function tellEditor(id: number, on: boolean): boolean {
  const detail = JSON.stringify({ id, on });
  return !document.dispatchEvent(new CustomEvent(WEAR_EVENT, { detail, cancelable: true }));
}
