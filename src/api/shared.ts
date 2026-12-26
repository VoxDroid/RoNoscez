import { maybe, obj, type Parser, some, str } from '../core/schema.ts';

export interface PageOf<T> {
  data: T[];
  next: string | null;
}

/** The list format that most Roblox services share. Odd entries are skipped. */
export function pageOf<T>(entry: Parser<T>): Parser<PageOf<T>> {
  const shape = obj({ data: some(entry), nextPageCursor: maybe(str) });
  return (value, path) => {
    const { data, nextPageCursor } = shape(value, path);
    return { data, next: nextPageCursor || null };
  };
}

/** Builds an address. Missing values are left out, the rest is escaped. */
export function url(service: string, path: string, query: Record<string, string | number | boolean | null> = {}): string {
  const address = new URL(`https://${service}.roblox.com${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== null) address.searchParams.set(key, String(value));
  }
  return address.href;
}

/** Follows a list to its end, up to a number of pages. */
export async function allPages<T>(
  load: (cursor: string | null) => Promise<PageOf<T>>,
  limit: number,
  onPage?: (soFar: T[]) => void,
): Promise<{ data: T[]; complete: boolean }> {
  const data: T[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < limit; page++) {
    const { data: more, next }: PageOf<T> = await load(cursor);
    data.push(...more);
    onPage?.(data);
    if (!next) return { data, complete: true };
    // The same page again would never end.
    if (next === cursor) break;
    cursor = next;
  }
  return { data, complete: false };
}

/**
 * Finds one entry of a long list, and reads only as many pages as that takes. Whoever asks while a page is on its way
 * waits for the same one.
 */
export function lookUp<T extends { id: number }>(load: (cursor: string | null) => Promise<PageOf<T>>) {
  const found = new Map<number, T>();
  let cursor: string | null = null;
  let pages = 0;
  let over = false;
  let reading: Promise<void> | null = null;
  const more = async () => {
    const { data, next } = await load(cursor);
    pages++;
    for (const entry of data) found.set(entry.id, entry);
    // The same page again would never end.
    over = !next || next === cursor;
    cursor = next;
  };
  return async (id: number, most: number): Promise<T | null> => {
    while (!found.has(id) && !over && pages < most) {
      reading ??= more().finally(() => {
        reading = null;
      });
      await reading;
    }
    return found.get(id) ?? null;
  };
}

/** Some services ask for the number of a session, but do not use it for what they answer. */
export const SESSION = '00000000-0000-4000-8000-000000000000';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
