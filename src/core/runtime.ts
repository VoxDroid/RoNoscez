import type { Api } from '../api/index.ts';
import { CATALOG, FEATURE_IDS, type FeatureId, type OptionsOf } from '../catalog.ts';
import { followPerson } from './person.ts';
import type { Page } from './router.ts';
import { samePage } from './router.ts';
import type { Settings } from './settings.ts';
import type { Vault } from './vault.ts';
import type { Watcher, Where } from './watch.ts';

/** What every feature gets to work with. */
export interface Services {
  api: Api;
  vault: Vault;
  watcher: Watcher;
}

export interface Context<I extends FeatureId> extends Services {
  page: Page;
  options: OptionsOf<I>;
  /** Whether another feature is on right now. */
  isOn: (id: FeatureId) => boolean;
  /** Ends when the user leaves the page or turns the feature off. */
  signal: AbortSignal;
  /** Runs `found` for every element that matches, now or later. */
  each<E extends Element = HTMLElement>(selector: string, found: (element: E) => void): void;
  /** Runs `show` for the person that a card is about, and again when Roblox uses the card for somebody else. */
  follow(card: Element, show: (id: number, signal: AbortSignal) => void | Promise<void>): void;
  /** The first element that matches. Never settles if the feature ends first. */
  first<E extends Element = HTMLElement>(selector: string): Promise<E>;
  /** Puts something in the page until the feature ends, or until the function that it returns is called. */
  place(node: Element, where: Where, anchor: Element): () => void;
}

export type Run<I extends FeatureId> = (context: Context<I>) => void | Promise<void>;
export type Features = { readonly [I in FeatureId]: Run<I> };

export interface RuntimeOptions extends Services {
  features: Features;
  settings: Settings;
  report: (id: FeatureId, error: unknown) => void;
}

/**
 * Starts and stops features. Each one gets its own AbortSignal, and a feature
 * that throws is reported and left alone: the others never notice.
 */
export class Runtime {
  #options: RuntimeOptions;
  #running = new Map<FeatureId, AbortController>();
  #page: Page = { kind: 'other' };

  constructor(options: RuntimeOptions) {
    this.#options = options;
  }

  get running(): FeatureId[] {
    return [...this.#running.keys()];
  }

  start(page: Page, signal: AbortSignal): void {
    this.#page = page;
    for (const id of FEATURE_IDS) this.#mount(id);
    this.#options.settings.onChange((changed) => {
      for (const id of changed) {
        this.#unmount(id);
        this.#mount(id);
      }
    }, signal);
    signal.addEventListener('abort', () => {
      for (const id of this.running) this.#unmount(id);
    });
  }

  go(page: Page): void {
    if (samePage(page, this.#page)) return;
    for (const id of this.running) if (CATALOG[id].pages !== 'all') this.#unmount(id);
    this.#page = page;
    for (const id of FEATURE_IDS) if (!this.#running.has(id)) this.#mount(id);
  }

  #mount<I extends FeatureId>(id: I): void {
    const { features, settings, report, api, vault, watcher } = this.#options;
    const { pages } = CATALOG[id];
    if (!settings.on(id) || (pages !== 'all' && !pages.includes(this.#page.kind))) return;
    const controller = new AbortController();
    const { signal } = controller;
    this.#running.set(id, controller);

    const guard = (work: () => void | Promise<void>) => {
      const failed = (error: unknown) => {
        if (!signal.aborted) report(id, error);
      };
      try {
        Promise.resolve(work()).catch(failed);
      } catch (error) {
        failed(error);
      }
    };

    const selectors = new WeakMap<Element, string>();
    const context: Context<I> = {
      api,
      vault,
      watcher,
      signal,
      page: this.#page,
      options: settings.options(id),
      isOn: (other) => settings.on(other),
      each: (selector, found) => watcher.each(selector, (element) => guard(() => found(element as never)), signal),
      follow: (card, show) => {
        const left = new AbortController();
        watcher.leaving(card, signal, () => left.abort());
        followPerson(card, AbortSignal.any([signal, left.signal]), (person, here) => guard(() => show(person, here)));
      },
      first: (selector) =>
        new Promise((resolve) => {
          void watcher.first(selector, signal).then((element) => {
            if (!element) return;
            selectors.set(element, selector);
            resolve(element as never);
          });
        }),
      place: (node, where, anchor) => watcher.keep(node, where, anchor, signal, selectors.get(anchor)),
    };
    guard(() => (features[id] as Run<I>)(context));
  }

  #unmount(id: FeatureId): void {
    this.#running.get(id)?.abort();
    this.#running.delete(id);
  }
}
