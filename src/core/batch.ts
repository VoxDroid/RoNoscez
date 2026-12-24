/**
 * Collects single lookups made close together and sends them as one request.
 * Answers are kept, so asking twice for the same key costs nothing.
 */
export class Batch<K extends string | number, V> {
  #load: (keys: K[]) => Promise<Map<K, V>>;
  #size: number;
  #delay: number;
  #known = new Map<K, Promise<V | null>>();
  #waiting: { key: K; resolve: (value: V | null) => void; reject: (reason: unknown) => void }[] = [];

  constructor(load: (keys: K[]) => Promise<Map<K, V>>, size: number, delay = 16) {
    this.#load = load;
    this.#size = size;
    this.#delay = delay;
  }

  /** Resolves to null when the service has no answer for this key. */
  get(key: K): Promise<V | null> {
    const known = this.#known.get(key);
    if (known) return known;
    const promise = new Promise<V | null>((resolve, reject) => {
      this.#waiting.push({ key, resolve, reject });
    });
    promise.catch(() => this.#known.delete(key));
    this.#known.set(key, promise);
    if (this.#waiting.length >= this.#size) void this.#flush();
    else if (this.#waiting.length === 1) setTimeout(() => void this.#flush(), this.#delay);
    return promise;
  }

  async #flush(): Promise<void> {
    const group = this.#waiting.splice(0);
    if (group.length === 0) return;
    try {
      const found = await this.#load(group.map((entry) => entry.key));
      for (const { key, resolve } of group) resolve(found.get(key) ?? null);
    } catch (error) {
      for (const { reject } of group) reject(error);
    }
  }
}
