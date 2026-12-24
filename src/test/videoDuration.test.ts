import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resolveFiniteVideoDuration,
  VIDEO_DURATION_PROBE_TIMEOUT_MS,
} from "@/video-editor/videoDuration";

afterEach(() => {
  vi.useRealTimers();
});

describe("resolveFiniteVideoDuration", () => {
  it("returns an already finite duration without seeking", async () => {
    const video = document.createElement("video");
    const setCurrentTime = vi.fn();
    Object.defineProperties(video, {
      duration: { configurable: true, value: 8 },
      currentTime: { configurable: true, get: () => 2, set: setCurrentTime },
    });

    await expect(resolveFiniteVideoDuration(video)).resolves.toBe(8);
    expect(setCurrentTime).not.toHaveBeenCalled();
  });

  it("probes an infinite MediaRecorder duration and restores the playhead", async () => {
    const video = document.createElement("video");
    let duration = Number.POSITIVE_INFINITY;
    let currentTime = 2;
    const seeks: number[] = [];
    Object.defineProperties(video, {
      duration: { configurable: true, get: () => duration },
      currentTime: {
        configurable: true,
        get: () => currentTime,
        set: (value: number) => {
          seeks.push(value);
          currentTime = value;
          if (value === Number.MAX_SAFE_INTEGER) {
            duration = 8;
            currentTime = duration;
          }
          queueMicrotask(() => video.dispatchEvent(new Event("seeked")));
        },
      },
    });

    await expect(resolveFiniteVideoDuration(video)).resolves.toBe(8);
    expect(seeks).toEqual([Number.MAX_SAFE_INTEGER, 2]);
    expect(currentTime).toBe(2);
  });

  it("rejects unavailable durations and cancellation", async () => {
    const unavailable = document.createElement("video");
    Object.defineProperty(unavailable, "duration", { configurable: true, value: Number.NaN });
    await expect(resolveFiniteVideoDuration(unavailable)).rejects.toThrow("duration is unavailable");

    const cancelled = document.createElement("video");
    Object.defineProperties(cancelled, {
      duration: { configurable: true, value: Number.POSITIVE_INFINITY },
      currentTime: { configurable: true, value: 0, writable: true },
    });
    const controller = new AbortController();
    controller.abort();
    await expect(resolveFiniteVideoDuration(cancelled, controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  it("times out an infinite-duration seek and ignores a late seek event", async () => {
    vi.useFakeTimers();
    const video = document.createElement("video");
    Object.defineProperties(video, {
      duration: { configurable: true, value: Number.POSITIVE_INFINITY },
      currentTime: { configurable: true, value: 0, writable: true },
    });

    const resolution = resolveFiniteVideoDuration(video);
    const rejection = expect(resolution).rejects.toThrow("duration is unavailable");
    await vi.advanceTimersByTimeAsync(VIDEO_DURATION_PROBE_TIMEOUT_MS);
    await rejection;

    video.dispatchEvent(new Event("seeked"));
    await vi.runAllTimersAsync();
  });

  it("lets abort win before the duration timeout", async () => {
    vi.useFakeTimers();
    const video = document.createElement("video");
    Object.defineProperties(video, {
      duration: { configurable: true, value: Number.POSITIVE_INFINITY },
      currentTime: { configurable: true, value: 0, writable: true },
    });
    const controller = new AbortController();
    const resolution = resolveFiniteVideoDuration(video, controller.signal);

    controller.abort();

    await expect(resolution).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(VIDEO_DURATION_PROBE_TIMEOUT_MS);
  });
});
