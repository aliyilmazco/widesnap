import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIDEO_RECORDING_OPTIONS,
  formatRecordingDuration,
  getPreferredVideoMimeType,
  getVideoFilename,
  getVideoQualityHeight,
  isExpiredVideoRecording,
  VIDEO_RESULT_TTL_MS,
} from "@/shared/videoCapture";

describe("video capture helpers", () => {
  it("uses the approved 480p, 720p, and default 1080p qualities", () => {
    expect(getVideoQualityHeight("480p")).toBe(480);
    expect(getVideoQualityHeight("720p")).toBe(720);
    expect(getVideoQualityHeight("1080p")).toBe(1080);
    expect(DEFAULT_VIDEO_RECORDING_OPTIONS).toEqual({ quality: "1080p", includeAudio: false });
  });

  it("formats a safe, local WebM filename and elapsed duration", () => {
    expect(getVideoFilename(Date.UTC(2026, 7, 6, 12, 34, 56, 789))).toBe(
      "widesnap-recording-2026-08-06T12-34-56-789Z.webm",
    );
    expect(formatRecordingDuration(0)).toBe("00:00");
    expect(formatRecordingDuration(61_999)).toBe("01:01");
    expect(formatRecordingDuration(-100)).toBe("00:00");
  });

  it("expires local results after 24 hours without deleting during clock rollback", () => {
    const now = 1_800_000_000_000;
    expect(isExpiredVideoRecording(now - VIDEO_RESULT_TTL_MS, now)).toBe(false);
    expect(isExpiredVideoRecording(now - VIDEO_RESULT_TTL_MS - 1, now)).toBe(true);
    expect(isExpiredVideoRecording(now + 1, now)).toBe(false);
  });

  it("prefers VP9, then VP8, then generic WebM", () => {
    expect(getPreferredVideoMimeType((mimeType) => mimeType.includes("vp8"))).toBe(
      "video/webm;codecs=vp8,opus",
    );
    expect(getPreferredVideoMimeType(() => false)).toBeUndefined();
  });
});
