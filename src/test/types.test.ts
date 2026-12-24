import { describe, it, expect } from "vitest";
import {
  type BackgroundMessage,
  CaptureMode,
  type ContentScriptMessage,
  type ControlVideoRecordingMessage,
  type ExtensionMessage,
  type OffscreenVideoState,
  MessageType,
  ToolType,
  ExportFormat,
} from "@/shared/types";

const captureIdentity = {
  attemptId: "attempt-1",
  documentToken: "document-1",
};

const backgroundMessages: BackgroundMessage[] = [
  { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
  {
    type: MessageType.START_VIDEO_RECORDING,
    requestId: "video-request-1",
    options: { quality: "1080p", includeAudio: false },
  },
  {
    type: MessageType.START_VIDEO_REGION_SELECTION,
    requestId: "video-request-2",
    options: { quality: "720p", includeAudio: true },
  },
  { type: MessageType.CANCEL_VIDEO_START, requestId: "video-request-2" },
  { type: MessageType.REFRESH_VIDEO_RECORDING_STATE },
  { type: MessageType.CONTROL_VIDEO_RECORDING, recordingId: "video-1", action: "stop" },
  {
    type: MessageType.REGION_SELECTED,
    ...captureIdentity,
    region: { x: 10, y: 20, width: 300, height: 120 },
    viewport: { width: 1280, height: 720, devicePixelRatio: 2 },
  },
  { type: MessageType.REGION_CANCELED, ...captureIdentity },
  {
    type: MessageType.VIDEO_REGION_SELECTED,
    ...captureIdentity,
    region: { x: 10, y: 20, width: 300, height: 120 },
    viewport: { width: 1280, height: 720, devicePixelRatio: 2 },
  },
  { type: MessageType.VIDEO_REGION_CANCELED, ...captureIdentity },
];

const contentScriptMessages: ContentScriptMessage[] = [
  { type: MessageType.GET_PAGE_INFO, ...captureIdentity },
  { type: MessageType.GET_FIXED_TOP_OVERLAY_HEIGHT, ...captureIdentity },
  { type: MessageType.PING },
  { type: MessageType.SAVE_SCROLL_POSITION, ...captureIdentity },
  { type: MessageType.RESTORE_SCROLL_POSITION, ...captureIdentity },
  { type: MessageType.HIDE_FIXED_ELEMENTS, ...captureIdentity },
  { type: MessageType.RESTORE_FIXED_ELEMENTS, ...captureIdentity },
  { type: MessageType.START_COUNTDOWN, seconds: 3, ...captureIdentity },
  { type: MessageType.REMOVE_COUNTDOWN, ...captureIdentity },
  { type: MessageType.START_REGION_SELECTION, ...captureIdentity },
  { type: MessageType.START_VIDEO_REGION_SELECTION, ...captureIdentity },
  { type: MessageType.GET_REGION_SELECTION_STATE, ...captureIdentity },
  { type: MessageType.CANCEL_REGION_SELECTION, ...captureIdentity },
  { type: MessageType.SCROLL_TO, y: 240, ...captureIdentity },
];

const allMessages: ExtensionMessage[] = [...backgroundMessages, ...contentScriptMessages];
const startingVideoState: OffscreenVideoState = {
  recordingId: "video-1",
  status: "starting",
};
const cancelStartingVideoMessage: ControlVideoRecordingMessage = {
  type: MessageType.CONTROL_VIDEO_RECORDING,
  recordingId: "video-starting",
  action: "stop",
  cancelStarting: true,
};

describe("CaptureMode", () => {
  it("has all expected modes", () => {
    expect(CaptureMode.FullPage).toBe("full-page");
    expect(CaptureMode.VisibleArea).toBe("visible-area");
    expect(CaptureMode.Region).toBe("region");
  });
});

describe("MessageType", () => {
  it("has all expected message types", () => {
    expect(Object.values(MessageType)).toEqual([
      "START_CAPTURE",
      "GET_PAGE_INFO",
      "GET_FIXED_TOP_OVERLAY_HEIGHT",
      "REGION_SELECTED",
      "REGION_CANCELED",
      "PING",
      "SAVE_SCROLL_POSITION",
      "RESTORE_SCROLL_POSITION",
      "HIDE_FIXED_ELEMENTS",
      "RESTORE_FIXED_ELEMENTS",
      "START_COUNTDOWN",
      "REMOVE_COUNTDOWN",
      "START_REGION_SELECTION",
      "GET_REGION_SELECTION_STATE",
      "CANCEL_REGION_SELECTION",
      "SCROLL_TO",
      "START_VIDEO_RECORDING",
      "START_VIDEO_REGION_SELECTION",
      "CANCEL_VIDEO_START",
      "REFRESH_VIDEO_RECORDING_STATE",
      "CONTROL_VIDEO_RECORDING",
      "VIDEO_REGION_SELECTED",
      "VIDEO_REGION_CANCELED",
      "OFFSCREEN_START_VIDEO",
      "OFFSCREEN_CONTROL_VIDEO",
      "OFFSCREEN_GET_VIDEO_STATE",
      "OFFSCREEN_ABORT_VIDEO",
      "OFFSCREEN_VIDEO_EVENT",
    ]);
  });

  it("keeps background and content-script message unions aligned", () => {
    expect(backgroundMessages).toHaveLength(10);
    expect(contentScriptMessages).toHaveLength(14);
    expect(allMessages).toHaveLength(24);
  });

  it("represents an offscreen recorder that is still starting", () => {
    expect(startingVideoState.status).toBe("starting");
  });

  it("represents an exact starting-session cancellation intent", () => {
    expect(cancelStartingVideoMessage.cancelStarting).toBe(true);
  });
});

describe("ToolType", () => {
  it("has all expected tools", () => {
    const tools = Object.values(ToolType);
    expect(tools).toContain("select");
    expect(tools).toContain("crop");
    expect(tools).toContain("freehand");
    expect(tools).toContain("arrow");
    expect(tools).toContain("rectangle");
    expect(tools).toContain("ellipse");
    expect(tools).toContain("text");
    expect(tools).toContain("highlight");
    expect(tools).toContain("blur");
    expect(tools).toContain("spotlight");
    expect(tools).toContain("magnifier");
    expect(tools).toContain("stamp");
    expect(tools).toContain("number-label");
    expect(tools).toContain("measure");
    expect(tools).toHaveLength(14);
  });
});

describe("ExportFormat", () => {
  it("has all expected formats", () => {
    expect(ExportFormat.PNG).toBe("png");
    expect(ExportFormat.JPG).toBe("jpg");
    expect(ExportFormat.WebP).toBe("webp");
    expect(ExportFormat.PDF).toBe("pdf");
  });
});
