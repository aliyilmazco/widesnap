const LOCK_PREFIX = "widesnap:";
const fallbackQueues = new Map<string, Promise<void>>();

type LockManagerLike = {
  request<T>(
    name: string,
    options: { mode: "exclusive" },
    callback: () => Promise<T>,
  ): Promise<T>;
};

function getLockManager(): LockManagerLike | null {
  if (typeof navigator === "undefined") {
    return null;
  }

  const candidate = (navigator as Navigator & { locks?: LockManagerLike }).locks;
  return candidate && typeof candidate.request === "function" ? candidate : null;
}

/**
 * Run a storage read-modify-write operation exclusively across extension
 * pages/workers. The in-memory queue keeps tests and older runtimes safe,
 * while Web Locks coordinates the popup, editor, and service worker.
 */
export async function withStorageLock<T>(
  name: string,
  task: () => Promise<T>,
): Promise<T> {
  const lockManager = getLockManager();
  if (lockManager) {
    return lockManager.request(`${LOCK_PREFIX}${name}`, { mode: "exclusive" }, task);
  }

  const previous = fallbackQueues.get(name) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(task);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  fallbackQueues.set(name, tail);

  try {
    return await run;
  } finally {
    if (fallbackQueues.get(name) === tail) {
      fallbackQueues.delete(name);
    }
  }
}
