import { createVideoRecorderController } from "./videoRecorderController";
import { handleOffscreenVideoMessage } from "./videoRecorderMessaging";

const controller = createVideoRecorderController();

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  return handleOffscreenVideoMessage(controller, message, sendResponse);
});
