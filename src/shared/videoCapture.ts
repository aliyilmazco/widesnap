import type { VideoQuality, VideoRecordingOptions } from "./types";

export const VIDEO_MAX_DURATION_MS = 15 * 60 * 1000;
export const VIDEO_RESULT_TTL_MS = 24 * 60 * 60 * 1000;
export const VIDEO_CHUNK_TIMESLICE_MS = 1_000;

const VIDEO_QUALITY_HEIGHTS: Readonly<Record<VideoQuality, number>> = {
  "480p": 480,
  "720p": 720,
  "1080p": 1080,
};

export const DEFAULT_VIDEO_RECORDING_OPTIONS: Readonly<VideoRecordingOptions> = {
  quality: "1080p",
  includeAudio: false,
};

export function getVideoQualityHeight(quality: VideoQuality): number {
  return VIDEO_QUALITY_HEIGHTS[quality];
}

export function getVideoFilename(createdAt: number): string {
  const stamp = new Date(createdAt).toISOString().replace(/[:.]/g, "-");
  return `widesnap-recording-${stamp}.webm`;
}

export function isExpiredVideoRecording(createdAt: number, now = Date.now()): boolean {
  const age = now - createdAt;
  return age > VIDEO_RESULT_TTL_MS;
}

export function formatRecordingDuration(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1_000));
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function getPreferredVideoMimeType(isSupported: (mimeType: string) => boolean): string | undefined {
  return [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ].find(isSupported);
}
