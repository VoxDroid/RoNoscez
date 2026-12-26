import { CATALOG, FEATURE_IDS, type FeatureId, type OptionSpec, type OptionsOf } from '../catalog.ts';
import type { Cell } from './vault.ts';
import { AUTOMATIC, isCurrency } from './worth.ts';

/** Room for something like "PHP 1,234.50". */
export const LONGEST_TEXT = 20;

export type OptionValue = string | boolean;
type Saved = Record<string, Record<string, OptionValue>>;

/** Only what differs from the defaults is saved, so new defaults reach everyone. */
export class Settings {
  #cell: Cell<Saved>;
  #saved: Saved = {};

  constructor(cell: Cell<Saved>) {
    this.#cell = cell;
  }

  async load(): Promise<this> {
    this.#saved = await this.#cell.get();
    return this;
  }

  on(id: FeatureId): boolean {
    const saved = this.#read(id)['on'];
    return typeof saved === 'boolean' ? saved : CATALOG[id].on;
  }

  options<I extends FeatureId>(id: I): OptionsOf<I> {
    const saved = this.#read(id);
    const specs = Object.entries(CATALOG[id].options);
    return Object.fromEntries(
      specs.map(([key, spec]) => [key, accept(spec, saved[key]) ? saved[key] : spec.default]),
    ) as OptionsOf<I>;
  }

  /** `key` is "on" or the name of an option. */
  async set(id: FeatureId, key: string, value: OptionValue): Promise<void> {
    const { options, on } = CATALOG[id];
    const spec = options[key];
    const fallback = key === 'on' ? on : spec?.default;
    if (key === 'on' ? typeof value !== 'boolean' : !spec || !accept(spec, value)) return;
    this.#saved = await this.#cell.update((saved) => {
      const { [id]: current = {}, ...others } = saved;
      const { [key]: _, ...rest } = current;
      const next = value === fallback ? rest : { ...rest, [key]: value };
      return Object.keys(next).length > 0 ? { ...others, [id]: next } : others;
    });
  }

  async reset(): Promise<void> {
    this.#saved = {};
    await this.#cell.set({});
  }

  /** Reports the features whose switch or options changed, in this tab or another. */
  onChange(callback: (changed: FeatureId[]) => void, signal: AbortSignal): void {
    let before = this.#snapshot();
    this.#cell.onChange((saved) => {
      this.#saved = saved;
      const after = this.#snapshot();
      const changed = FEATURE_IDS.filter((id) => before.get(id) !== after.get(id));
      before = after;
      if (changed.length > 0) callback(changed);
    }, signal);
  }

  #read(id: FeatureId): Record<string, OptionValue> {
    return this.#saved[id] ?? {};
  }

  #snapshot(): Map<FeatureId, string> {
    return new Map(FEATURE_IDS.map((id) => [id, JSON.stringify([this.on(id), this.options(id)])]));
  }
}

function accept(spec: OptionSpec, value: unknown): boolean {
  switch (spec.type) {
    case 'toggle':
      return typeof value === 'boolean';
    case 'choice':
      return spec.values.includes(value as string);
    case 'color':
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    case 'currency':
      return value === AUTOMATIC || (typeof value === 'string' && isCurrency(value));
    case 'text':
      return typeof value === 'string' && value.length <= LONGEST_TEXT;
  }
}
