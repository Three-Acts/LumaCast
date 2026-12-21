/** Share in-flight and successful reads. Only the failed entry becomes retryable. */
export function onceBy<A extends string | void, T>(loader: (arg: A) => Promise<T>): (arg: A) => Promise<T> {
  const cache = new Map<A, Promise<T>>();
  return (arg) => {
    const cached = cache.get(arg);
    if (cached) return cached;

    const pending = loader(arg).catch((error: unknown) => {
      if (cache.get(arg) === pending) cache.delete(arg);
      throw error;
    });
    cache.set(arg, pending);
    return pending;
  };
}

/** A collection-wide loader has a single entry for the whole build. */
export function once<T>(loader: () => Promise<T>): () => Promise<T> {
  const load = onceBy<void, T>(loader);
  return () => load();
}
