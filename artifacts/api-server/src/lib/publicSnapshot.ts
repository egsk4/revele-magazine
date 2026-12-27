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
