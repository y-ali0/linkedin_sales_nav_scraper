import {
  buildLinkedInPeopleSearchUrl,
  extractSerpCandidatesFromHrefs,
  isLinkedInLoginPage,
  pickBestProfileUrl,
  type SerpCandidate,
} from "../lib/searchProfileUrl";

const SEARCH_FALLBACK_DELAY_MS = 2000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForTabLoad(tabId: number, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete") {
      await sleep(800);
      return;
    }
    await sleep(200);
  }
  throw new Error("LinkedIn search tab did not finish loading");
}

function scrapeLinkedInPeopleSearchInPage(): {
  entries: { href: string; context: string }[];
  pageUrl: string;
  pageText: string;
} {
  const entries: { href: string; context: string }[] = [];
  const seen = new Set<string>();
  const selectors = [
    "main a[href*='/in/']",
    ".entity-result__title-text a[href*='/in/']",
    '[data-view-name*="search-entity"] a[href*="/in/"]',
    'a[href*="/in/"]',
  ];

  for (const selector of selectors) {
    const anchors = document.querySelectorAll<HTMLAnchorElement>(selector);
    for (const anchor of anchors) {
      const href = anchor.href || anchor.getAttribute("href") || "";
      if (!href.includes("/in/") || seen.has(href)) continue;
      seen.add(href);

      const card =
        anchor.closest("li") ??
        anchor.closest('[data-view-name*="search-entity"]') ??
        anchor.closest(".entity-result") ??
        anchor.closest("div");

      const context = (
        card?.textContent ??
        anchor.textContent ??
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 500);

      entries.push({ href, context });
    }
  }

  return {
    entries,
    pageUrl: window.location.href,
    pageText: document.body?.innerText ?? "",
  };
}

export async function linkedinSearchFallback(
  fullName: string,
  company: string,
): Promise<{ public_profile_url: string; error?: string }> {
  const searchUrl = buildLinkedInPeopleSearchUrl(fullName, company);

  let tabId: number | undefined;
  try {
    const tab = await chrome.tabs.create({ url: searchUrl, active: false });
    tabId = tab.id;
    if (!tabId) {
      return { public_profile_url: "", error: "Could not open LinkedIn search tab" };
    }

    await waitForTabLoad(tabId);

    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: scrapeLinkedInPeopleSearchInPage,
    });

    const scrapeResult = result as {
      entries: { href: string; context: string }[];
      pageUrl: string;
      pageText: string;
    };

    if (isLinkedInLoginPage(scrapeResult.pageUrl, scrapeResult.pageText)) {
      return {
        public_profile_url: "",
        error: "Not logged into LinkedIn",
      };
    }

    const candidates: SerpCandidate[] = extractSerpCandidatesFromHrefs(
      scrapeResult.entries,
    );
    const publicUrl = pickBestProfileUrl(candidates, fullName, company);

    if (!publicUrl) {
      return {
        public_profile_url: "",
        error: "No linkedin.com/in URL found in LinkedIn search results",
      };
    }

    return { public_profile_url: publicUrl };
  } catch (err) {
    return {
      public_profile_url: "",
      error: (err as Error).message ?? "LinkedIn search fallback failed",
    };
  } finally {
    if (tabId !== undefined) {
      try {
        await chrome.tabs.remove(tabId);
      } catch {
        // tab may already be closed
      }
    }
    await sleep(SEARCH_FALLBACK_DELAY_MS);
  }
}
