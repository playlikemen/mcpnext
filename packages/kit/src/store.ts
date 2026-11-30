/** Minimal key-value storage. Most servers never touch it. */
export interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { ttlSeconds?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface Entry {
  readonly value: string;
  readonly expiresAt: number | undefined;
}

/** In-process store. The default for stdio, tests, and single-instance HTTP. */
export class MemoryStore implements Store {
  readonly #entries = new Map<string, Entry>();
  readonly #maxEntries: number;
  readonly #now: () => number;

  constructor(options: { maxEntries?: number; now?: () => number } = {}) {
    this.#maxEntries = options.maxEntries ?? 10_000;
    this.#now = options.now ?? Date.now;
  }

  async get(key: string): Promise<string | null> {
    const entry = this.#entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== undefined && entry.expiresAt <= this.#now()) {
      this.#entries.delete(key);
      return null;
    }
    return entry.value;
  }

  async put(key: string, value: string, options: { ttlSeconds?: number } = {}): Promise<void> {
    if (this.#entries.size >= this.#maxEntries && !this.#entries.has(key)) {
      const oldest = this.#entries.keys().next();
      if (!oldest.done) this.#entries.delete(oldest.value);
    }
    const expiresAt = options.ttlSeconds === undefined ? undefined : this.#now() + options.ttlSeconds * 1000;
    this.#entries.delete(key);
    this.#entries.set(key, { value, expiresAt });
  }

  async delete(key: string): Promise<void> {
    this.#entries.delete(key);
  }
}

/** Prefixes every key, so servers sharing one backing store cannot collide. */
export function namespacedStore(store: Store, namespace: string): Store {
  const prefix = `${namespace}:`;
  return {
    get: (key) => store.get(prefix + key),
    put: (key, value, options) => store.put(prefix + key, value, options),
    delete: (key) => store.delete(prefix + key),
  };
}

/** Caches a JSON-serialisable computation in the store. */
export async function cached<T>(
  store: Store,
  key: string,
  ttlSeconds: number,
  compute: () => Promise<T>,
): Promise<T> {
  const hit = await store.get(key);
  if (hit !== null) return JSON.parse(hit) as T;
  const value = await compute();
  await store.put(key, JSON.stringify(value), { ttlSeconds });
  return value;
}
