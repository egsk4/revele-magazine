// Only for identical anonymous GETs. Never share account data or cache errors.
export function publicSnapshot<T>(read: () => Promise<T>, ttlMs = 1000) {
  let current: Promise<T> | undefined;
  let expires = 0;
  function clear() {
    current = undefined;
    expires = 0;
  }
  function get() {
    if (current && performance.now() < expires) return current;
    const pending = Promise.resolve().then(read);
    current = pending;
    expires = Infinity;
    pending.then(
      () => {
        if (current === pending) expires = performance.now() + ttlMs;
      },
      () => {
        if (current === pending) clear();
      },
    );
    return pending;
  }
  return { get, clear };
}

// Bound memory even when every request asks for a different public item.
export function publicItems<T>(
  read: (id: string) => Promise<T>,
  capacity = 128,
) {
  const entries = new Map<string, ReturnType<typeof publicSnapshot<T>>>();
  return {
    clear: () => entries.clear(),
    get(id: string) {
      let item = entries.get(id);
      if (!item) {
        if (entries.size >= capacity)
          entries.delete(entries.keys().next().value!);
        item = publicSnapshot(() => read(id));
        entries.set(id, item);
      }
      return item.get();
    },
  };
}
