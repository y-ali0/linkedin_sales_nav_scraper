import type { BackgroundMessage, MessageResponse } from "../lib/types";
import {
  cancelExport,
  checkActiveTab,
  downloadPartial,
  getExportState,
  resumeExport,
  startExport,
} from "./exportJob";
import {
  cancelMeetAlfredExport,
  checkMeetAlfredTab,
  downloadMeetAlfredPartial,
  getMeetAlfredState,
  resumeMeetAlfredExport,
  startMeetAlfredExport,
} from "./meetAlfredJob";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!isBackgroundMessage(message)) {
    return false;
  }

  handleMessage(message)
    .then((data) => sendResponse({ ok: true, data } satisfies MessageResponse))
    .catch((err: Error) =>
      sendResponse({
        ok: false,
        error: err.message ?? "Background error",
      } satisfies MessageResponse),
    );
  return true;
});

function isBackgroundMessage(message: unknown): message is BackgroundMessage {
  if (!message || typeof message !== "object") return false;
  const type = (message as { type?: string }).type;
  return (
    type === "START_EXPORT" ||
    type === "CANCEL_EXPORT" ||
    type === "RESUME_EXPORT" ||
    type === "DOWNLOAD_PARTIAL" ||
    type === "GET_STATE" ||
    type === "CHECK_TAB" ||
    type === "START_MEET_ALFRED_EXPORT" ||
    type === "CANCEL_MEET_ALFRED_EXPORT" ||
    type === "RESUME_MEET_ALFRED_EXPORT" ||
    type === "DOWNLOAD_MEET_ALFRED_PARTIAL" ||
    type === "GET_MEET_ALFRED_STATE"
  );
}

async function handleMessage(message: BackgroundMessage) {
  switch (message.type) {
    case "START_EXPORT":
      return startExport(message.settings);
    case "CANCEL_EXPORT":
      await cancelExport();
      return getExportState();
    case "RESUME_EXPORT":
      return resumeExport();
    case "DOWNLOAD_PARTIAL":
      await downloadPartial();
      return getExportState();
    case "GET_STATE":
      return getExportState();
    case "CHECK_TAB":
      return checkActiveTab();
    case "START_MEET_ALFRED_EXPORT":
      return startMeetAlfredExport(message.settings);
    case "CANCEL_MEET_ALFRED_EXPORT":
      await cancelMeetAlfredExport();
      return getMeetAlfredState();
    case "RESUME_MEET_ALFRED_EXPORT":
      return resumeMeetAlfredExport();
    case "DOWNLOAD_MEET_ALFRED_PARTIAL":
      await downloadMeetAlfredPartial();
      return getMeetAlfredState();
    case "GET_MEET_ALFRED_STATE":
      return getMeetAlfredState();
    default:
      throw new Error("Unknown background message");
  }
}
