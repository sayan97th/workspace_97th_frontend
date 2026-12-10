/**
 * Shares one read between the many parts of a page that ask for the same thing at about the
 * same time. A dashboard stacks up to 50 boards and each one used to fetch the same workspace
 * roster and board members on mount: now the calls with the same key share one request, and an
 * answer is reused for `reuse_ms` afterwards. A failed request is never kept.
 */
export type RequestCache<T> = {
  get: (key: string, load: () => Promise<T>) => Promise<T>;
  /** Forgets one key (after a write that changes it), or every key. */
  clear: (key?: string) => void;
};

export const createRequestCache = <T>(reuse_ms: number): RequestCache<T> => {
  const entries = new Map<string, { promise: Promise<T>; settled_at: number | null }>();

  return {
    get(key, load) {
      const entry = entries.get(key);
      const is_fresh = entry && (entry.settled_at === null || Date.now() - entry.settled_at < reuse_ms);
      if (entry && is_fresh) return entry.promise;

      const promise = load();
      const next = { promise, settled_at: null as number | null };
      entries.set(key, next);
      promise.then(
        () => {
          next.settled_at = Date.now();
        },
        () => {
          if (entries.get(key) === next) entries.delete(key);
        }
      );
      return promise;
    },
    clear(key) {
      if (key === undefined) entries.clear();
      else entries.delete(key);
    },
  };
};
