// Cross-frame single-flight for cache fetches: pages that share one origin (a stage embed and a music embed,
// two tabs) take a Web Lock per store key, so a group missing from IndexedDB is downloaded by one of them and
// the others read it from the store once the lock frees.

export type KeyLock = <T>(key: string, task: () => Promise<T>) => Promise<T>;

/** No cross-frame lock (tests, browsers without Web Locks). */
export const noLock: KeyLock = (_key, task) => task();

/** One Web Lock per key; runs the task unlocked where `navigator.locks` is missing. */
export const webLock: KeyLock = (key, task) => {
  const locks = typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LockManager }).locks;
  return locks ? locks.request(`sim-cache:${key}`, task) : task();
};
