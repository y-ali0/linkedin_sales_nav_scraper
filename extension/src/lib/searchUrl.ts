export interface NormalizedSearchUrl {
  searchUrl: string;
  searchId: string;
}

const RECENT_SEARCH_ID_PATTERNS = [
  /recentSearchParam:\(id:(\d+)/i,
  /recentSearchParam%3A\(id%3A(\d+)/i,
  /savedSearchId=(\d+)/i,
  /savedSearchId%3D(\d+)/i,
];

export function extractSearchId(rawUrl: string): string {
  for (const pattern of RECENT_SEARCH_ID_PATTERNS) {
    const match = rawUrl.match(pattern);
    if (match?.[1]) return match[1];
  }
  return "";
}

export function normalizeSearchUrl(rawUrl: string, page = 1): NormalizedSearchUrl {
  const searchId = extractSearchId(rawUrl);

  try {
    const base = new URL(rawUrl, "https://www.linkedin.com");

    if (searchId) {
      const compact = new URL("/sales/search/people", base.origin);
      compact.searchParams.set("recentSearchId", searchId);
      if (page > 1) compact.searchParams.set("page", String(page));
      return {
        searchId,
        searchUrl: `${compact.origin}${compact.pathname}${compact.search}`,
      };
    }

    const sessionId = base.searchParams.get("sessionId");
    const compact = new URL("/sales/search/people", base.origin);
    if (sessionId) compact.searchParams.set("sessionId", sessionId);
    if (page > 1) compact.searchParams.set("page", String(page));

    return {
      searchId: "",
      searchUrl: `${compact.origin}${compact.pathname}${compact.search}`,
    };
  } catch {
    return { searchId, searchUrl: rawUrl.split("#")[0] };
  }
}
