import { afterEach } from 'vitest';
import { $, page } from '../../../support/feature.ts';

/** An experience card as Roblox draws it. The name goes in as text. */
export function addCard(placeId: number, name: string, into: ParentNode = document.body): HTMLAnchorElement {
  const holder = document.createElement('ul');
  holder.innerHTML = `<li class="list-item game-card game-tile" id="card-${placeId}"><div class="game-card-container" data-testid="game-tile"><a class="game-card-link" href="https://www.roblox.com/games/${placeId}/Name"><div class="game-card-thumb-container"><img></div><div class="game-card-name game-name-title"></div></a></div></li>`;
  $('.game-card-name', holder).textContent = name;
  into.appendChild(holder);
  return $<HTMLAnchorElement>('a', holder);
}

/** A part of the page that is not a card. */
export function addElsewhere(): HTMLElement {
  page('<p id="elsewhere">Elsewhere</p>');
  return $('#elsewhere');
}

export function hover(element: Element): void {
  element.dispatchEvent(new Event('pointerover', { bubbles: true }));
}

let listeners = new AbortController();

afterEach(() => {
  listeners.abort();
  listeners = new AbortController();
});

/** Records what is joined, and keeps the page from leaving. */
export function joins(): unknown[] {
  const seen: unknown[] = [];
  document.addEventListener(
    'ronoscez:join',
    (event) => {
      seen.push(JSON.parse((event as CustomEvent<string>).detail));
      event.preventDefault();
    },
    { signal: listeners.signal },
  );
  return seen;
}

/** Records the links that are followed, and keeps the page from leaving. */
export function follows(): (string | null)[] {
  const seen: (string | null)[] = [];
  document.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element).closest('a');
      if (!link || event.defaultPrevented) return;
      seen.push(link.getAttribute('href'));
      event.preventDefault();
    },
    { signal: listeners.signal },
  );
  return seen;
}

/** An answer of the games service. */
export function experience(id: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    rootPlaceId: id * 10,
    name: `Experience ${id}`,
    creator: { id: 1, name: 'Builder', type: 'User' },
    playing: 1234,
    visits: 2_500_000,
    maxPlayers: 20,
    created: '2020-01-05T12:00:00Z',
    updated: '2026-01-07T12:00:00Z',
    genre_l1: 'Adventure',
    ...extra,
  };
}

/** A storage change made by another tab. */
export async function saveElsewhere(entries: Record<string, unknown>): Promise<void> {
  await chrome.storage.local.set(entries);
}

export function toastText(): string | null {
  return document.querySelector('.rn-toast > span')?.textContent ?? null;
}
