import type { ScrapePageResult } from "../lib/types";
import { fingerprintCards, parseLeadCard } from "../lib/parseLead";
import { normalizeSearchUrl } from "../lib/searchUrl";
import { queryFirst, SELECTORS } from "../lib/selectors";
import {
  collectAllLeadCards,
  getLeadCardsSnapshot,
} from "./collectCards";

const PEOPLE_SEARCH_PATTERN = /\/sales\/search\/people/;

export function isPeopleSearchPage(): boolean {
  return PEOPLE_SEARCH_PATTERN.test(window.location.pathname);
}

const SEARCH_PARAM_KEYS = [
  "savedSearchId",
  "query",
  "sessionId",
  "searchId",
  "recentSearchId",
];

function urlHasSearchParams(url: URL): boolean {
  return SEARCH_PARAM_KEYS.some((key) => url.searchParams.has(key));
}

export function getCanonicalSearchUrl(): string {
  return getSearchMeta().searchUrl;
}

function getRawSearchUrl(): string {
  const page = getCurrentPageNumber();

  const withPage = (href: string): string => {
    try {
      const url = new URL(href, window.location.origin);
      if (page > 1) url.searchParams.set("page", String(page));
      return `${url.origin}${url.pathname}${url.search}`;
    } catch {
      return href;
    }
  };

  try {
    const current = new URL(window.location.href);
    if (current.search && urlHasSearchParams(current)) {
      return withPage(current.href);
    }

    if (current.hash) {
      const hashBody = current.hash.replace(/^#/, "");
      if (
        hashBody.includes("savedSearchId") ||
        hashBody.includes("query=") ||
        hashBody.includes("sessionId")
      ) {
        const hashUrl = hashBody.startsWith("http")
          ? new URL(hashBody)
          : new URL(
              `${current.pathname}${hashBody.startsWith("?") ? hashBody : `?${hashBody}`}`,
              current.origin,
            );
        return withPage(hashUrl.href);
      }
    }
  } catch {
    // fall through to DOM lookups
  }

  const savedLink = document.querySelector(
    'a[href*="savedSearchId"]',
  ) as HTMLAnchorElement | null;
  if (savedLink?.href) return withPage(savedLink.href);

  const savedIdEl = document.querySelector("[data-saved-search-id]");
  const savedId = savedIdEl?.getAttribute("data-saved-search-id");
  if (savedId) {
    const url = new URL("/sales/search/people", window.location.origin);
    url.searchParams.set("savedSearchId", savedId);
    return withPage(url.href);
  }

  return withPage(window.location.href.split("#")[0]);
}

export function getSearchMeta(): { searchUrl: string; searchId: string } {
  const page = getCurrentPageNumber();
  return normalizeSearchUrl(getRawSearchUrl(), page);
}

export function getCurrentPageNumber(): number {
  const params = new URLSearchParams(window.location.search);
  const page = Number(params.get("page") ?? "1");
  return Number.isFinite(page) && page > 0 ? page : 1;
}

export function getTotalResults(): number | null {
  const bodyText = document.body.innerText;
  const patterns = [
    /([\d,]+)\s+results?/i,
    /([\d,]+)\s+leads?/i,
    /Showing\s+[\d,]+\s+of\s+([\d,]+)/i,
  ];

  for (const pattern of patterns) {
    const match = bodyText.match(pattern);
    if (match) {
      const n = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(n) && n > 0) return n;
    }
  }

  for (const selector of SELECTORS.resultCount) {
    const el = document.querySelector(selector);
    const text = el?.textContent ?? "";
    const match = text.match(/([\d,]+)/);
    if (match) {
      const n = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(n) && n > 0) return n;
    }
  }

  return null;
}

function getLeadCards(): Element[] {
  return getLeadCardsSnapshot();
}

async function waitForCardsChange(
  previousFingerprint: string,
  timeoutMs = 15000,
): Promise<Element[]> {
  return new Promise((resolve, reject) => {
    const start = Date.now();

    const check = async () => {
      const cards = await collectAllLeadCards();
      const fp = fingerprintCards(cards);
      if (cards.length > 0 && fp !== previousFingerprint) {
        observer.disconnect();
        resolve(cards);
        return;
      }
      if (Date.now() - start > timeoutMs) {
        observer.disconnect();
        reject(new Error("Timed out waiting for search results to load"));
      }
    };

    const observer = new MutationObserver(() => {
      void check();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    void check();
  });
}

export async function waitForCards(timeoutMs = 10000): Promise<Element[]> {
  const existing = getLeadCards();
  if (existing.length > 0) return collectAllLeadCards();

  return new Promise((resolve, reject) => {
    const start = Date.now();
    const observer = new MutationObserver(() => {
      void collectAllLeadCards().then((cards) => {
        if (cards.length > 0) {
          observer.disconnect();
          resolve(cards);
        } else if (Date.now() - start > timeoutMs) {
          observer.disconnect();
          reject(new Error("No search result cards found on this page"));
        }
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });

    setTimeout(() => {
      void collectAllLeadCards().then((cards) => {
        if (cards.length > 0) {
          observer.disconnect();
          resolve(cards);
        }
      });
    }, 500);
  });
}

export async function scrapeCurrentPage(
  _searchUrl: string,
): Promise<ScrapePageResult> {
  if (!isPeopleSearchPage()) {
    return {
      rows: [],
      hasNextPage: false,
      currentPage: 1,
      totalResults: null,
      pageFingerprint: "",
      isPeopleSearch: false,
    };
  }

  const cards = await waitForCards();
  const currentPage = getCurrentPageNumber();
  const { searchUrl: searchUrlCanonical, searchId } = getSearchMeta();

  const rows = cards
    .map((card) =>
      parseLeadCard(card, searchUrlCanonical, searchId, currentPage),
    )
    .filter((row): row is NonNullable<typeof row> => row !== null);

  return {
    rows,
    hasNextPage: hasNextPageButton(),
    currentPage,
    totalResults: getTotalResults(),
    pageFingerprint: fingerprintCards(cards),
    isPeopleSearch: true,
  };
}

function findPaginationRoot(): ParentNode {
  return queryFirst(document, SELECTORS.pagination) ?? document;
}

export function hasNextPageButton(): boolean {
  const root = findPaginationRoot();
  const next = queryFirst(root, SELECTORS.nextButton);
  if (!(next instanceof HTMLButtonElement)) return false;
  return !next.disabled && next.getAttribute("aria-disabled") !== "true";
}

export async function goToNextPage(
  previousFingerprint: string,
): Promise<ScrapePageResult> {
  const root = findPaginationRoot();
  const next = queryFirst(root, SELECTORS.nextButton);

  if (!(next instanceof HTMLButtonElement) || next.disabled) {
    throw new Error("No next page available");
  }

  next.click();
  await waitForCardsChange(previousFingerprint);
  await sleep(500);
  return scrapeCurrentPage(window.location.href);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getPageInfo(): Promise<ScrapePageResult> {
  const cards = getLeadCards();
  return {
    rows: [],
    hasNextPage: hasNextPageButton(),
    currentPage: getCurrentPageNumber(),
    totalResults: getTotalResults(),
    pageFingerprint: fingerprintCards(cards),
    isPeopleSearch: isPeopleSearchPage(),
  };
}
