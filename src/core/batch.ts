interface Known<V> {
  until: number;
  answer: Promise<V | null>;
}

const MAX_KNOWN = 1000;

/**
 * Collects single lookups made close together and sends them as one request.
 * Answers are kept for a while, so asking twice for the same key costs nothing.
 */
export class Batch<K extends string | number, V> {
  #load: (keys: K[]) => Promise<Map<K, V>>;
  #size: number;
  #keep: number;
  #delay: number;
  #known = new Map<K, Known<V>>();
  #waiting: { key: K; resolve: (value: V | null) => void; reject: (reason: unknown) => void }[] = [];

  /** `keep` is how long an answer may be used again, in milliseconds. */
  constructor(load: (keys: K[]) => Promise<Map<K, V>>, size: number, keep: number, delay = 16) {
    this.#load = load;
    this.#size = size;
    this.#keep = keep;
    this.#delay = delay;
  }

  /** Resolves to null when the service has no answer for this key. */
  get(key: K): Promise<V | null> {
    const known = this.#known.get(key);
    if (known && known.until > Date.now()) return known.answer;
    const answer = new Promise<V | null>((resolve, reject) => {
      this.#waiting.push({ key, resolve, reject });
    });
    const entry = { until: Date.now() + this.#keep, answer };
    this.#known.delete(key);
    this.#known.set(key, entry);
    if (this.#known.size > MAX_KNOWN) this.#known.delete(this.#known.keys().next().value as K);
    // No answer may only mean "not yet", as with a picture that is still being made.
    const forget = () => {
      if (this.#known.get(key) === entry) this.#known.delete(key);
    };
    answer.then((value) => value === null && forget(), forget);
    if (this.#waiting.length >= this.#size) void this.#flush();
    else if (this.#waiting.length === 1) setTimeout(() => void this.#flush(), this.#delay);
    return answer;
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
