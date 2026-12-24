const JOURNAL_SEQUENCE_DATABASE = "widesnap-session-journal-sequence";
const JOURNAL_SEQUENCE_DATABASE_VERSION = 1;
const JOURNAL_SEQUENCE_STORE = "sequence";

let fallbackOwnerGeneration = 0;

/**
 * Allocates a globally increasing owner generation for append-only journals.
 *
 * The database name is intentionally stable: video, capture-attempt, and
 * feedback journals must share one sequence even when their MV3 contexts are
 * restarted independently.
 */
export async function allocateDurableJournalGeneration(
  minimumGeneration = 0,
  timeoutMs = 1_000,
): Promise<number> {
  incrementJournalSequence(minimumGeneration);
  if (typeof indexedDB === "undefined") {
    // Supported MV3 Chrome workers always expose IndexedDB. This fallback is
    // limited to non-extension consumers such as lightweight unit-test realms.
    if (typeof chrome !== "undefined" && typeof chrome.runtime?.id === "string") {
      throw new Error("IndexedDB is unavailable for the video session journal.");
    }
    fallbackOwnerGeneration = incrementJournalSequence(
      Math.max(fallbackOwnerGeneration, minimumGeneration),
    );
    return fallbackOwnerGeneration;
  }

  const database = await openJournalSequenceDatabase(timeoutMs);
  try {
    return await allocateJournalSequenceKey(database, minimumGeneration, timeoutMs);
  } finally {
    database.close();
  }
}

async function openJournalSequenceDatabase(timeoutMs: number): Promise<IDBDatabase> {
  const request = indexedDB.open(
    JOURNAL_SEQUENCE_DATABASE,
    JOURNAL_SEQUENCE_DATABASE_VERSION,
  );
  let abandoned = false;
  const open = new Promise<IDBDatabase>((resolve, reject) => {
    request.addEventListener("upgradeneeded", () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(JOURNAL_SEQUENCE_STORE)) {
        database.createObjectStore(JOURNAL_SEQUENCE_STORE, {
          autoIncrement: true,
        });
      }
    });
    request.addEventListener("success", () => {
      if (abandoned) {
        request.result.close();
        return;
      }
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      abandoned = true;
      reject(request.error ?? new Error("Could not open the video session journal sequence."));
    });
    request.addEventListener("blocked", () => {
      abandoned = true;
      reject(new Error("The video session journal sequence upgrade is blocked."));
    });
  });
  return waitForJournalGenerationResult(
    open,
    timeoutMs,
    "The video session journal sequence open timed out.",
    () => {
      abandoned = true;
    },
  );
}

async function allocateJournalSequenceKey(
  database: IDBDatabase,
  minimumGeneration: number,
  timeoutMs: number,
): Promise<number> {
  const transaction = database.transaction(JOURNAL_SEQUENCE_STORE, "readwrite");
  const store = transaction.objectStore(JOURNAL_SEQUENCE_STORE);
  const request = store.add({});
  let generation: number | null = null;
  const allocation = new Promise<number>((resolve, reject) => {
    const abortWithError = (error: unknown) => {
      try {
        transaction.abort();
      } catch {
        // The transaction may already have failed.
      }
      reject(error);
    };
    const deleteAllocatedKey = (key: number) => {
      try {
        const deletion = store.delete(key);
        deletion.addEventListener("error", () => {
          abortWithError(
            deletion.error ?? new Error("Could not compact the video session journal sequence."),
          );
        });
      } catch (error) {
        abortWithError(error);
      }
    };
    const acceptAllocatedKey = (key: IDBValidKey) => {
      if (!isNonNegativeSafeInteger(key) || key === 0) {
        abortWithError(new Error("The video session journal sequence is invalid."));
        return;
      }
      generation = key;
      deleteAllocatedKey(key);
    };

    request.addEventListener("success", () => {
      if (!isNonNegativeSafeInteger(request.result) || request.result === 0) {
        abortWithError(new Error("The video session journal sequence is invalid."));
        return;
      }
      if (request.result > minimumGeneration) {
        acceptAllocatedKey(request.result);
        return;
      }

      deleteAllocatedKey(request.result);
      const recoveredGeneration = incrementJournalSequence(minimumGeneration);
      let recovery: IDBRequest<IDBValidKey>;
      try {
        recovery = store.add({}, recoveredGeneration);
      } catch (error) {
        abortWithError(error);
        return;
      }
      recovery.addEventListener("success", () => {
        if (recovery.result !== recoveredGeneration) {
          abortWithError(new Error("The recovered video session journal sequence is invalid."));
          return;
        }
        acceptAllocatedKey(recovery.result);
      });
      recovery.addEventListener("error", () => {
        abortWithError(
          recovery.error ?? new Error("Could not recover the video session journal sequence."),
        );
      });
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("Could not allocate a video session journal sequence."));
    });
    transaction.addEventListener("complete", () => {
      if (generation === null) {
        reject(new Error("The video session journal sequence transaction completed empty."));
        return;
      }
      resolve(generation);
    });
    transaction.addEventListener("abort", () => {
      reject(transaction.error ?? new Error("The video session journal sequence was aborted."));
    });
    transaction.addEventListener("error", () => {
      reject(transaction.error ?? new Error("The video session journal sequence failed."));
    });
  });

  return waitForJournalGenerationResult(
    allocation,
    timeoutMs,
    "The video session journal sequence allocation timed out.",
    () => {
      try {
        transaction.abort();
      } catch {
        // A transaction that completed at the timeout boundary needs no abort.
      }
    },
  );
}

function incrementJournalSequence(value: number): number {
  if (value >= Number.MAX_SAFE_INTEGER) {
    throw new Error("The video session journal generation is exhausted.");
  }
  return value + 1;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

async function waitForJournalGenerationResult<T>(
  operation: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
  onTimeout?: () => void,
): Promise<T> {
  let timeout = 0;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          reject(new DOMException(timeoutMessage, "TimeoutError"));
          onTimeout?.();
        }, Math.max(1, timeoutMs)) as unknown as number;
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}
