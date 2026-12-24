// Capture modes
export enum CaptureMode {
  FullPage = "full-page",
  VisibleArea = "visible-area",
  Region = "region",
}

export type VideoQuality = "480p" | "720p" | "1080p";
export type VideoRecordingAction = "pause" | "resume" | "stop";
export type VideoRecordingStatus = "idle" | "starting" | "recording" | "paused" | "finalizing";

export interface VideoRecordingOptions {
  quality: VideoQuality;
  includeAudio: boolean;
}

/** A viewport-relative crop, normalized to the [0, 1] range. */
export interface VideoCaptureRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Message types for chrome.runtime messaging
export enum MessageType {
  START_CAPTURE = "START_CAPTURE",
  GET_PAGE_INFO = "GET_PAGE_INFO",
  GET_FIXED_TOP_OVERLAY_HEIGHT = "GET_FIXED_TOP_OVERLAY_HEIGHT",
  REGION_SELECTED = "REGION_SELECTED",
  REGION_CANCELED = "REGION_CANCELED",
  PING = "PING",
  SAVE_SCROLL_POSITION = "SAVE_SCROLL_POSITION",
  RESTORE_SCROLL_POSITION = "RESTORE_SCROLL_POSITION",
  HIDE_FIXED_ELEMENTS = "HIDE_FIXED_ELEMENTS",
  RESTORE_FIXED_ELEMENTS = "RESTORE_FIXED_ELEMENTS",
  START_COUNTDOWN = "START_COUNTDOWN",
  REMOVE_COUNTDOWN = "REMOVE_COUNTDOWN",
  START_REGION_SELECTION = "START_REGION_SELECTION",
  GET_REGION_SELECTION_STATE = "GET_REGION_SELECTION_STATE",
  CANCEL_REGION_SELECTION = "CANCEL_REGION_SELECTION",
  SCROLL_TO = "SCROLL_TO",
  START_VIDEO_RECORDING = "START_VIDEO_RECORDING",
  START_VIDEO_REGION_SELECTION = "START_VIDEO_REGION_SELECTION",
  CANCEL_VIDEO_START = "CANCEL_VIDEO_START",
  REFRESH_VIDEO_RECORDING_STATE = "REFRESH_VIDEO_RECORDING_STATE",
  CONTROL_VIDEO_RECORDING = "CONTROL_VIDEO_RECORDING",
  VIDEO_REGION_SELECTED = "VIDEO_REGION_SELECTED",
  VIDEO_REGION_CANCELED = "VIDEO_REGION_CANCELED",
  OFFSCREEN_START_VIDEO = "OFFSCREEN_START_VIDEO",
  OFFSCREEN_CONTROL_VIDEO = "OFFSCREEN_CONTROL_VIDEO",
  OFFSCREEN_GET_VIDEO_STATE = "OFFSCREEN_GET_VIDEO_STATE",
  OFFSCREEN_ABORT_VIDEO = "OFFSCREEN_ABORT_VIDEO",
  OFFSCREEN_VIDEO_EVENT = "OFFSCREEN_VIDEO_EVENT",
}

// Page dimension info returned by content script
export interface PageInfo {
  scrollWidth: number;
  scrollHeight: number;
  clientWidth: number;
  clientHeight: number;
  devicePixelRatio: number;
  /** True if scroll happens on an inner container, not the document */
  usesInnerScroll: boolean;
  /** Scroll container's position in viewport (only for inner scroll) */
  containerRect?: { top: number; left: number; width: number; height: number };
  /** Height of top-anchored fixed/sticky content to restore after document stitching */
  fixedTopOverlayHeight?: number;
}

// Region selection coordinates
export interface RegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CaptureAttemptIdentity {
  attemptId: string;
  documentToken: string;
}

export interface ContentScriptReady {
  status: "ready";
  documentToken: string;
}

export interface RegionViewport {
  width: number;
  height: number;
  devicePixelRatio: number;
}

// Message payloads
export interface StartCaptureMessage {
  type: MessageType.START_CAPTURE;
  /** Delay in seconds before capture (0 = immediate) */
  delay?: number;
  mode: CaptureMode;
}

export interface StartVideoRecordingMessage {
  type: MessageType.START_VIDEO_RECORDING;
  requestId: string;
  options: VideoRecordingOptions;
}

export interface StartVideoRegionSelectionMessage {
  type: MessageType.START_VIDEO_REGION_SELECTION;
  requestId: string;
  options: VideoRecordingOptions;
}

export interface CancelVideoStartMessage {
  type: MessageType.CANCEL_VIDEO_START;
  requestId: string;
}

export interface RefreshVideoRecordingStateMessage {
  type: MessageType.REFRESH_VIDEO_RECORDING_STATE;
}

export interface ControlVideoRecordingMessage {
  type: MessageType.CONTROL_VIDEO_RECORDING;
  recordingId: string;
  action: VideoRecordingAction;
  cancelStarting?: boolean;
}

/** Reply sent to the popup after the service worker accepts or rejects a video action. */
export interface VideoRecordingActionResponse {
  ok: boolean;
  error?: string;
}

export interface OffscreenStartVideoMessage {
  type: MessageType.OFFSCREEN_START_VIDEO;
  target: "offscreen";
  recordingId: string;
  streamId: string;
  options: VideoRecordingOptions;
  title: string;
  url: string;
  region?: VideoCaptureRegion;
}

export interface OffscreenControlVideoMessage {
  type: MessageType.OFFSCREEN_CONTROL_VIDEO;
  target: "offscreen";
  recordingId: string;
  action: VideoRecordingAction;
}

export interface OffscreenGetVideoStateMessage {
  type: MessageType.OFFSCREEN_GET_VIDEO_STATE;
  target: "offscreen";
}

export interface OffscreenAbortVideoMessage {
  type: MessageType.OFFSCREEN_ABORT_VIDEO;
  target: "offscreen";
  recordingId: string;
}

export interface OffscreenVideoState {
  recordingId: string;
  status: Extract<VideoRecordingStatus, "starting" | "recording" | "paused" | "finalizing">;
}

export interface OffscreenVideoEventMessage {
  type: MessageType.OFFSCREEN_VIDEO_EVENT;
  recordingId: string;
  status: Exclude<VideoRecordingStatus, "idle" | "starting"> | "stopped" | "error";
  error?: string;
}

export interface GetPageInfoMessage extends CaptureAttemptIdentity {
  type: MessageType.GET_PAGE_INFO;
}

export interface GetFixedTopOverlayHeightMessage
  extends CaptureAttemptIdentity {
  type: MessageType.GET_FIXED_TOP_OVERLAY_HEIGHT;
}

export interface FixedTopOverlayHeightResponse {
  fixedTopOverlayHeight: number;
}

export interface PingMessage {
  type: MessageType.PING;
}

export interface RegionSelectedMessage extends CaptureAttemptIdentity {
  type: MessageType.REGION_SELECTED;
  region: RegionRect;
  viewport: RegionViewport;
}

export interface RegionCanceledMessage extends CaptureAttemptIdentity {
  type: MessageType.REGION_CANCELED;
}

export interface VideoRegionSelectedMessage extends CaptureAttemptIdentity {
  type: MessageType.VIDEO_REGION_SELECTED;
  region: RegionRect;
  viewport: RegionViewport;
}

export interface VideoRegionCanceledMessage extends CaptureAttemptIdentity {
  type: MessageType.VIDEO_REGION_CANCELED;
}

export interface SaveScrollPositionMessage extends CaptureAttemptIdentity {
  type: MessageType.SAVE_SCROLL_POSITION;
}

export interface RestoreScrollPositionMessage extends CaptureAttemptIdentity {
  type: MessageType.RESTORE_SCROLL_POSITION;
}

export interface HideFixedElementsMessage extends CaptureAttemptIdentity {
  type: MessageType.HIDE_FIXED_ELEMENTS;
}

export interface RestoreFixedElementsMessage extends CaptureAttemptIdentity {
  type: MessageType.RESTORE_FIXED_ELEMENTS;
}

export interface StartCountdownMessage extends CaptureAttemptIdentity {
  type: MessageType.START_COUNTDOWN;
  seconds: number;
}

export interface RemoveCountdownMessage extends CaptureAttemptIdentity {
  type: MessageType.REMOVE_COUNTDOWN;
}

export interface StartRegionSelectionMessage extends CaptureAttemptIdentity {
  type: MessageType.START_REGION_SELECTION;
}

export interface StartVideoRegionSelectorMessage extends CaptureAttemptIdentity {
  type: MessageType.START_VIDEO_REGION_SELECTION;
}

export interface GetRegionSelectionStateMessage
  extends CaptureAttemptIdentity {
  type: MessageType.GET_REGION_SELECTION_STATE;
}

export interface RegionSelectionState {
  active: boolean;
}

export interface CancelRegionSelectionMessage extends CaptureAttemptIdentity {
  type: MessageType.CANCEL_REGION_SELECTION;
}

export interface ScrollToMessage extends CaptureAttemptIdentity {
  type: MessageType.SCROLL_TO;
  y: number;
}

export type BackgroundMessage =
  | StartCaptureMessage
  | StartVideoRecordingMessage
  | StartVideoRegionSelectionMessage
  | CancelVideoStartMessage
  | RefreshVideoRecordingStateMessage
  | ControlVideoRecordingMessage
  | RegionSelectedMessage
  | RegionCanceledMessage
  | VideoRegionSelectedMessage
  | VideoRegionCanceledMessage;

export type ContentScriptMessage =
  | GetPageInfoMessage
  | GetFixedTopOverlayHeightMessage
  | PingMessage
  | SaveScrollPositionMessage
  | RestoreScrollPositionMessage
  | HideFixedElementsMessage
  | RestoreFixedElementsMessage
  | StartCountdownMessage
  | RemoveCountdownMessage
  | StartRegionSelectionMessage
  | StartVideoRegionSelectorMessage
  | GetRegionSelectionStateMessage
  | CancelRegionSelectionMessage
  | ScrollToMessage;

export type OffscreenMessage =
  | OffscreenStartVideoMessage
  | OffscreenControlVideoMessage
  | OffscreenGetVideoStateMessage
  | OffscreenAbortVideoMessage
  | OffscreenVideoEventMessage;

export type ExtensionMessage = BackgroundMessage | ContentScriptMessage | OffscreenMessage;

// Editor tool types
export enum ToolType {
  Select = "select",
  Crop = "crop",
  Freehand = "freehand",
  Arrow = "arrow",
  Rectangle = "rectangle",
  Ellipse = "ellipse",
  Text = "text",
  Highlight = "highlight",
  Blur = "blur",
  Spotlight = "spotlight",
  Magnifier = "magnifier",
  Stamp = "stamp",
  NumberLabel = "number-label",
  Measure = "measure",
}

export type AnnotationLayerType = Exclude<ToolType, ToolType.Select | ToolType.Crop>;

// Export formats
export enum ExportFormat {
  PNG = "png",
  JPG = "jpg",
  WebP = "webp",
  PDF = "pdf",
}

interface AnnotationNodeBase<T extends AnnotationLayerType, A extends AnnotationLayerAttrsBase> {
  id: string;
  type: T;
  name: string;
  visible: boolean;
  locked: boolean;
  attrs: A;
}

export type StampKind = "check" | "cross" | "warning" | "question" | "star" | "thumbUp" | "heart";

interface AnnotationLayerAttrsBase {
  rotation?: number;
  points?: number[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  radiusX?: number;
  radiusY?: number;
  radius?: number;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  textFill?: string;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  opacity?: number;
  blurIntensity?: number;
  blurMode?: "blur" | "pixelate";
  cornerRadius?: number;
  arrowEnd?: "single" | "double";
  number?: number;
  dash?: number[];
  stampKind?: StampKind;
  zoomFactor?: number;
  backgroundFill?: string;
  backgroundPadding?: number;
  backgroundRadius?: number;
  backgroundOpacity?: number;
}

export interface FreehandLayerAttrs extends AnnotationLayerAttrsBase {
  points?: number[];
  stroke?: string;
  strokeWidth?: number;
}

export interface ArrowLayerAttrs extends AnnotationLayerAttrsBase {
  points?: number[];
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  arrowEnd?: "single" | "double";
  dash?: number[];
}

export interface RectangleLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  cornerRadius?: number;
}

export interface EllipseLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  radiusX?: number;
  radiusY?: number;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
}

export interface TextLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  text?: string;
  fontSize?: number;
  fill?: string;
  fontFamily?: string;
  backgroundFill?: string;
  backgroundPadding?: number;
  backgroundRadius?: number;
  backgroundOpacity?: number;
}

export interface HighlightLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  opacity?: number;
}

export interface BlurLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  blurIntensity?: number;
  blurMode?: "blur" | "pixelate";
}

export interface SpotlightLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  cornerRadius?: number;
  opacity?: number;
  stroke?: string;
  strokeWidth?: number;
}

export interface MagnifierLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  radius?: number;
  zoomFactor?: number;
  stroke?: string;
  strokeWidth?: number;
}

export interface StampLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  radius?: number;
  stampKind?: StampKind;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
}

export interface NumberLabelLayerAttrs extends AnnotationLayerAttrsBase {
  x?: number;
  y?: number;
  number?: number;
  radius?: number;
  fill?: string;
  textFill?: string;
}

export interface MeasureLayerAttrs extends AnnotationLayerAttrsBase {
  points?: number[];
  stroke?: string;
  strokeWidth?: number;
  dash?: number[];
}

export type AnnotationLayerAttrs =
  | FreehandLayerAttrs
  | ArrowLayerAttrs
  | RectangleLayerAttrs
  | EllipseLayerAttrs
  | TextLayerAttrs
  | HighlightLayerAttrs
  | BlurLayerAttrs
  | SpotlightLayerAttrs
  | MagnifierLayerAttrs
  | StampLayerAttrs
  | NumberLabelLayerAttrs
  | MeasureLayerAttrs;

export type FreehandLayer = AnnotationNodeBase<ToolType.Freehand, FreehandLayerAttrs>;
export type ArrowLayer = AnnotationNodeBase<ToolType.Arrow, ArrowLayerAttrs>;
export type RectangleLayer = AnnotationNodeBase<ToolType.Rectangle, RectangleLayerAttrs>;
export type EllipseLayer = AnnotationNodeBase<ToolType.Ellipse, EllipseLayerAttrs>;
export type TextLayer = AnnotationNodeBase<ToolType.Text, TextLayerAttrs>;
export type HighlightLayer = AnnotationNodeBase<ToolType.Highlight, HighlightLayerAttrs>;
export type BlurLayer = AnnotationNodeBase<ToolType.Blur, BlurLayerAttrs>;
export type SpotlightLayer = AnnotationNodeBase<ToolType.Spotlight, SpotlightLayerAttrs>;
export type MagnifierLayer = AnnotationNodeBase<ToolType.Magnifier, MagnifierLayerAttrs>;
export type StampLayer = AnnotationNodeBase<ToolType.Stamp, StampLayerAttrs>;
export type NumberLabelLayer = AnnotationNodeBase<ToolType.NumberLabel, NumberLabelLayerAttrs>;
export type MeasureLayer = AnnotationNodeBase<ToolType.Measure, MeasureLayerAttrs>;

// Annotation node (stored in layers). The persisted object shape is unchanged.
export type AnnotationNode =
  | FreehandLayer
  | ArrowLayer
  | RectangleLayer
  | EllipseLayer
  | TextLayer
  | HighlightLayer
  | BlurLayer
  | SpotlightLayer
  | MagnifierLayer
  | StampLayer
  | NumberLabelLayer
  | MeasureLayer;
