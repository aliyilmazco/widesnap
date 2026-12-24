import { describe, expect, it, vi } from "vitest";
import { withStorageLock } from "@/shared/storageLock";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("withStorageLock", () => {
  it("serializes tasks that use the same lock name", async () => {
    const firstGate = deferred<void>();
    const order: string[] = [];

    const first = withStorageLock("history", async () => {
      order.push("first:start");
      await firstGate.promise;
      order.push("first:end");
      return "first";
    });
    const second = withStorageLock("history", async () => {
      order.push("second:start");
      order.push("second:end");
      return "second";
    });

    await vi.waitFor(() => {
      expect(order).toEqual(["first:start"]);
    });
    firstGate.resolve();

    await expect(Promise.all([first, second])).resolves.toEqual(["first", "second"]);
    expect(order).toEqual(["first:start", "first:end", "second:start", "second:end"]);
  });

  it("continues the queue after a task rejects", async () => {
    const first = withStorageLock("settings", async () => {
      throw new Error("storage failed");
    });
    const second = withStorageLock("settings", async () => "recovered");

    await expect(first).rejects.toThrow("storage failed");
    await expect(second).resolves.toBe("recovered");
  });

  it("allows different lock names to make progress independently", async () => {
    const historyGate = deferred<void>();
    const settingsTask = vi.fn();

    const history = withStorageLock("history", async () => {
      await historyGate.promise;
    });
    const settings = withStorageLock("settings", async () => {
      settingsTask();
    });

    await settings;
    expect(settingsTask).toHaveBeenCalledOnce();
    historyGate.resolve();
    await history;
  });
});
