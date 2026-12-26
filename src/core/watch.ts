/** At the 'end' is more than 'append': it stays there when Roblox adds something later, as next to or before something does. */
export type Where = 'before' | 'after' | 'prepend' | 'append' | 'end';

function put(node: Element, where: Where, anchor: Element): void {
  anchor[where === 'end' ? 'append' : where](node);
}

/**
 * Whether something of Roblox got between a node and the place it was given. What other features put there may stay.
 * With 'append', any place will do.
 */
function drifted({ node, where, anchor }: Kept): boolean {
  if (where === 'append') return false;
  const beside = where === 'before' || where === 'after';
  if (node.parentElement !== (beside ? anchor.parentElement : anchor)) return true;
  const way = where === 'before' || where === 'end' ? 'nextElementSibling' : 'previousElementSibling';
  let next = node[way];
  // A list item around an entry of a menu cannot be `.rn`, whose rules would undo the look of the entry.
  while (next && next !== anchor && next.matches('.rn, .rn-menu-item, script, style, template')) next = next[way];
  return next !== (beside ? anchor : null);
}

interface Kept {
  node: Element;
  where: Where;
  anchor: Element;
  selector: string | undefined;
  left: number;
  /** When it was last put back. */
  last: number;
  /** Since when its surroundings are out of the page, or null while they are in it. */
  away: number | null;
  remove: () => void;
}

/** Something that has work of its own to end once it is out of the page. */
interface Guest {
  element: Element;
  away: number | null;
  gone: () => void;
}

const RESTORES = 5;
/** Roblox takes parts out and puts them back, as with tabs. After this long they are not coming back. */
export const AWAY = 60_000;

interface Watch {
  selector: string;
  seen: WeakSet<Element>;
  found: (element: Element) => void;
}

/**
 * One MutationObserver for the whole extension.
 *
 * It looks only at nodes that were added, rejects most of them with a single
 * combined selector, and switches itself off when nothing is being watched.
 */
export class Watcher {
  #watches = new Set<Watch>();
  #kept = new Set<Kept>();
  #guests = new Set<Guest>();
  #combined = '';
  #observer = new MutationObserver((records) => this.#scan(records));
  #root: Node;

  constructor(root: Node = document) {
    this.#root = root;
  }

  get active(): boolean {
    return this.#watches.size + this.#kept.size + this.#guests.size > 0;
  }

  /** Calls `found` once for every element that matches, now or later. */
  each<E extends Element = HTMLElement>(selector: string, found: (element: E) => void, signal: AbortSignal): void {
    if (signal.aborted) return;
    const watch: Watch = { selector, seen: new WeakSet(), found: found as (element: Element) => void };
    this.#add(watch);
    signal.addEventListener('abort', () => this.#remove(watch), { once: true });
    for (const element of (this.#root as ParentNode).querySelectorAll(selector)) this.#hit(watch, element);
  }

  /** Waits for the first match. Resolves to null when the signal ends first. */
  first<E extends Element = HTMLElement>(selector: string, signal: AbortSignal): Promise<E | null> {
    return new Promise((resolve) => {
      const done = new AbortController();
      signal.addEventListener('abort', () => resolve(null), { once: true, signal: done.signal });
      if (signal.aborted) {
        resolve(null);
        return;
      }
      this.each<E>(
        selector,
        (element) => {
          resolve(element);
          done.abort();
        },
        AbortSignal.any([signal, done.signal]),
      );
    });
  }

  /**
   * Puts a node in the page, and puts it back when Roblox draws that part again
   * and drops it. If the anchor itself was replaced, `selector` finds the new
   * one. It gives up after a few times, so it can never fight with the page.
   */
  keep(node: Element, where: Where, anchor: Element, signal: AbortSignal, selector?: string): () => void {
    if (signal.aborted) return () => undefined;
    // Whoever waited for an answer may hold a part that Roblox has drawn again since.
    if (selector && !anchor.isConnected) anchor = (this.#root as ParentNode).querySelector(selector) ?? anchor;
    const remove = () => {
      signal.removeEventListener('abort', remove);
      this.#release(kept);
      // Several features can share one node. The last one takes it along.
      if (![...this.#kept].some((other) => other.node === node)) node.remove();
    };
    const kept: Kept = { node, where, anchor, selector, left: RESTORES, last: 0, away: null, remove };
    this.#observe();
    this.#kept.add(kept);
    // Something that several features share is there already. Putting it in again would take the focus out of it.
    const inside = where === 'append' || where === 'prepend' || where === 'end';
    const there = inside
      ? node.parentElement === anchor
      : anchor[where === 'before' ? 'previousElementSibling' : 'nextElementSibling'] === node;
    if (!there) put(node, where, anchor);
    signal.addEventListener('abort', remove);
    return remove;
  }

  /** Says when an element has left the page for good, so that nothing holds on to it. */
  leaving(element: Element, signal: AbortSignal, gone: () => void): void {
    if (signal.aborted) return;
    const end = () => {
      signal.removeEventListener('abort', end);
      this.#guests.delete(guest);
      this.#rest();
    };
    const guest: Guest = {
      element,
      away: null,
      gone: () => {
        end();
        gone();
      },
    };
    this.#observe();
    this.#guests.add(guest);
    signal.addEventListener('abort', end);
  }

  #release(kept: Kept): void {
    this.#kept.delete(kept);
    this.#rest();
  }

  #observe(): void {
    if (!this.active) this.#observer.observe(this.#root, { childList: true, subtree: true });
  }

  #rest(): void {
    if (!this.active) this.#observer.disconnect();
  }

  #add(watch: Watch): void {
    this.#observe();
    this.#watches.add(watch);
    this.#combine();
  }

  #remove(watch: Watch): void {
    this.#watches.delete(watch);
    this.#combine();
    this.#rest();
  }

  #combine(): void {
    this.#combined = [...new Set([...this.#watches].map((watch) => watch.selector))].join(',');
  }

  #hit(watch: Watch, element: Element): void {
    if (!this.#watches.has(watch) || watch.seen.has(element)) return;
    watch.seen.add(element);
    watch.found(element);
  }

  #scan(records: MutationRecord[]): void {
    const now = Date.now();
    for (const guest of this.#guests) {
      if (guest.element.isConnected) guest.away = null;
      else {
        guest.away ??= now;
        if (now - guest.away >= AWAY) guest.gone();
      }
    }
    for (const kept of this.#kept) {
      if (kept.node.isConnected) {
        kept.away = null;
        if (!kept.anchor.isConnected) {
          const next = kept.selector && (this.#root as ParentNode).querySelector(kept.selector);
          if (!next) continue;
          kept.anchor = next;
        }
        // The browser hands over a page in pieces, and Roblox adds to it later, so something else can come in between.
        // Whoever is typing in it keeps the focus, and the place.
        if (!drifted(kept) || kept.node.contains(document.activeElement)) continue;
      } else if (!kept.anchor.isConnected) {
        // Without a selector there is nothing to wait for: a new anchor gets a new node.
        if (!kept.selector) {
          // One that went along with its surroundings stays there. Roblox may put them back.
          kept.away ??= now;
          if (!kept.node.parentNode || now - kept.away >= AWAY) kept.remove();
          continue;
        }
        const next = (this.#root as ParentNode).querySelector(kept.selector);
        if (!next) continue;
        kept.anchor = next;
      }
      put(kept.node, kept.where, kept.anchor);
      // Nor is it a fight while the page is still on its way.
      if (document.readyState === 'loading') continue;
      // What happens now and then, all day long, is no fight.
      if (now - kept.last >= AWAY) kept.left = RESTORES;
      kept.last = now;
      if (--kept.left === 0) this.#release(kept);
    }
    if (this.#combined) this.#find(records);
  }

  #find(records: MutationRecord[]): void {
    const matches = new Set<Element>();
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element) || !node.isConnected || matches.has(node)) continue;
        if (node.matches(this.#combined)) matches.add(node);
        if (node.firstElementChild) {
          for (const inner of node.querySelectorAll(this.#combined)) matches.add(inner);
        }
      }
    }
    for (const element of matches) {
      for (const watch of [...this.#watches]) {
        if (element.matches(watch.selector)) this.#hit(watch, element);
      }
    }
  }
}
