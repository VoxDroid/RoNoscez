export type Where = 'before' | 'after' | 'prepend' | 'append';

interface Kept {
  node: Element;
  where: Where;
  anchor: Element;
  selector: string | undefined;
  left: number;
  remove: () => void;
}

const RESTORES = 5;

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
  #combined = '';
  #observer = new MutationObserver((records) => this.#scan(records));
  #root: Node;

  constructor(root: Node = document) {
    this.#root = root;
  }

  get active(): boolean {
    return this.#watches.size + this.#kept.size > 0;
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
    const remove = () => {
      this.#release(kept);
      node.remove();
      signal.removeEventListener('abort', remove);
    };
    const kept: Kept = { node, where, anchor, selector, left: RESTORES, remove };
    this.#observe();
    this.#kept.add(kept);
    anchor[where](node);
    signal.addEventListener('abort', remove);
    return remove;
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
    for (const kept of this.#kept) {
      if (kept.node.isConnected) continue;
      if (!kept.anchor.isConnected) {
        // Without a selector there is nothing to wait for: a new anchor gets a new node.
        if (!kept.selector) {
          // One that went along with its surroundings stays there. Roblox may put them back.
          if (!kept.node.parentNode) kept.remove();
          continue;
        }
        const next = (this.#root as ParentNode).querySelector(kept.selector);
        if (!next) continue;
        kept.anchor = next;
      }
      kept.anchor[kept.where](kept.node);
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
