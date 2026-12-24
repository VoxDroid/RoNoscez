import type { Api } from '../../src/api/index.ts';
import { CATALOG, FEATURE_IDS, type FeatureId, type OptionsOf } from '../../src/catalog.ts';
import { matchPage, type Page } from '../../src/core/router.ts';
import { type Features, Runtime } from '../../src/core/runtime.ts';
import { Settings } from '../../src/core/settings.ts';
import { createVault, type Vault } from '../../src/core/vault.ts';
import { Watcher } from '../../src/core/watch.ts';
import { features } from '../../src/features/index.ts';
import type { FakeStorage } from './chrome.ts';
import { FakeRoblox, fakeApi } from './roblox.ts';

export interface Running {
  roblox: FakeRoblox;
  api: Api;
  vault: Vault;
  watcher: Watcher;
  /** What the feature threw, if anything. */
  errors: unknown[];
  stop: () => void;
}

let running: (() => void)[] = [];

export function stopFeatures(): void {
  for (const stop of running) stop();
  running = [];
}

/**
 * Runs one feature the way the extension does: with the real runtime, watcher,
 * storage and API code. Only the network and the page are made up.
 */
export async function run<I extends FeatureId>(
  id: I,
  where: string | Page,
  routes: Record<string, unknown> = {},
  options: Partial<OptionsOf<I>> = {},
  /** Other features that are on at the same time. They do run. */
  also: readonly FeatureId[] = [],
): Promise<Running> {
  const storage = (chrome.storage.local as unknown as FakeStorage).area;
  const vault = createVault(storage);
  const off = FEATURE_IDS.filter((other) => other !== id && CATALOG[other].on && !also.includes(other));
  await vault.settings.set({
    ...Object.fromEntries(off.map((other) => [other, { on: false }])),
    ...Object.fromEntries(also.map((other) => [other, { on: true }])),
    [id]: { on: true, ...(options as Record<string, string | boolean>) },
  });
  if (typeof where === 'string') history.replaceState(null, '', where);
  const roblox = new FakeRoblox(routes);
  const api = fakeApi(roblox);
  const errors: unknown[] = [];
  const watcher = new Watcher(document);
  const runtime = new Runtime({
    api,
    vault,
    watcher,
    features: features as Features,
    settings: await new Settings(vault.settings).load(),
    report: (_, error) => errors.push(error),
  });
  const controller = new AbortController();
  const stop = () => controller.abort();
  running.push(stop);
  runtime.start(typeof where === 'string' ? matchPage(location.href) : where, controller.signal);
  return { roblox, api, vault, watcher, errors, stop };
}

/** Signs a made-up person in, the way Roblox marks it in a page. */
export function signIn(userId = 7): void {
  document.head.insertAdjacentHTML('beforeend', `<meta name="user-data" data-userid="${userId}">`);
}

/** Adds HTML to the page. */
export function page(html: string): void {
  document.body.insertAdjacentHTML('beforeend', html);
}

/** The first match, which has to be there. */
export function $<E extends Element = HTMLElement>(selector: string, root: ParentNode = document): E {
  const found = root.querySelector<E>(selector);
  if (!found) throw new Error(`Nothing matches ${selector} in:\n${document.body.innerHTML.slice(0, 2000)}`);
  return found;
}

export function $$<E extends Element = HTMLElement>(selector: string, root: ParentNode = document): E[] {
  return [...root.querySelectorAll<E>(selector)];
}

/** Text with the spaces tidied up. */
export function textOf(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** The button or link with this name, whether it is written or only spoken. */
export function byName<E extends HTMLElement = HTMLButtonElement>(name: string, root: ParentNode = document): E {
  const found = $$<E>('button, a, select, input, textarea, [role=switch]', root).find(
    (element) =>
      element.getAttribute('aria-label') === name ||
      textOf(element) === name ||
      textOf(element.closest('label')).startsWith(name),
  );
  if (!found) throw new Error(`No control is called "${name}" in:\n${document.body.innerHTML.slice(0, 2000)}`);
  return found;
}

/** Chooses an option the way a person would. */
export function choose(name: string, value: string, root: ParentNode = document): void {
  const list = byName<HTMLSelectElement>(name, root);
  list.value = value;
  list.dispatchEvent(new Event('change'));
}
