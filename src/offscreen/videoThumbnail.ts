export const VIDEO_THUMBNAIL_WIDTH = 320;
export const VIDEO_THUMBNAIL_HEIGHT = 180;
export const VIDEO_THUMBNAIL_TIMEOUT_MS = 1_500;

const VIDEO_THUMBNAIL_JPEG_QUALITY = 0.72;

export async function createVideoThumbnail(blob: Blob): Promise<string | null> {
  const sourceUrl = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = sourceUrl;

  try {
    await waitForFirstFrame(video);
    if (video.videoWidth <= 0 || video.videoHeight <= 0) return null;

    const canvas = document.createElement("canvas");
    canvas.width = VIDEO_THUMBNAIL_WIDTH;
    canvas.height = VIDEO_THUMBNAIL_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) return null;

    const scale = Math.min(
      VIDEO_THUMBNAIL_WIDTH / video.videoWidth,
      VIDEO_THUMBNAIL_HEIGHT / video.videoHeight,
    );
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const x = Math.round((VIDEO_THUMBNAIL_WIDTH - width) / 2);
    const y = Math.round((VIDEO_THUMBNAIL_HEIGHT - height) / 2);

    context.fillStyle = "#0f172a";
    context.fillRect(0, 0, VIDEO_THUMBNAIL_WIDTH, VIDEO_THUMBNAIL_HEIGHT);
    context.drawImage(video, x, y, width, height);
    const thumbnail = canvas.toDataURL("image/jpeg", VIDEO_THUMBNAIL_JPEG_QUALITY);
    return thumbnail.startsWith("data:image/jpeg") ? thumbnail : null;
  } catch {
    return null;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(sourceUrl);
  }
}

function waitForFirstFrame(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Video thumbnail generation timed out."));
    }, VIDEO_THUMBNAIL_TIMEOUT_MS);
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("loadeddata", onLoadedData);
      video.removeEventListener("error", onError);
    };
    const onLoadedData = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Video thumbnail source could not be decoded."));
    };

    video.addEventListener("loadeddata", onLoadedData, { once: true });
    video.addEventListener("error", onError, { once: true });
  });
}
