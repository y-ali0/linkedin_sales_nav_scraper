import type { ContentMessage, MessageResponse } from "../lib/types";
import { resolvePublicUrl } from "./resolvePublicUrl";
import {
  getPageInfo,
  goToNextPage,
  scrapeCurrentPage,
} from "./scrapePage";

chrome.runtime.onMessage.addListener((message: ContentMessage, _sender, sendResponse) => {
  handleMessage(message)
    .then((data) => sendResponse({ ok: true, data } satisfies MessageResponse))
    .catch((err: Error) =>
      sendResponse({
        ok: false,
        error: err.message ?? "Unknown content script error",
      } satisfies MessageResponse),
    );
  return true;
});

async function handleMessage(message: ContentMessage) {
  switch (message.type) {
    case "SCRAPE_PAGE":
      return scrapeCurrentPage(message.searchUrl);
    case "GO_TO_NEXT_PAGE": {
      const info = await getPageInfo();
      return goToNextPage(info.pageFingerprint);
    }
    case "GET_PAGE_INFO":
      return getPageInfo();
    case "RESOLVE_PUBLIC_URL":
      return resolvePublicUrl(message.profileUrl, message.fullName);
    default:
      throw new Error("Unknown message type");
  }
}
