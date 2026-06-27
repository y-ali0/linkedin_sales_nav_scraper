import { extractSearchId, normalizeSearchUrl } from "./searchUrl";

const SAMPLE_BLOB =
  "https://www.linkedin.com/sales/search/people?query=(recentSearchParam%3A(id%3A5673471730%2CdoLogHistory%3Atrue)%2Cfilters%3AList())&sessionId=abc";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

export function runSearchUrlTests(): void {
  assert(extractSearchId(SAMPLE_BLOB) === "5673471730", "extractSearchId");

  const normalized = normalizeSearchUrl(SAMPLE_BLOB, 1);
  assert(normalized.searchId === "5673471730", "searchId in normalized");
  assert(
    normalized.searchUrl.includes("recentSearchId=5673471730"),
    "compact search url",
  );
  assert(normalized.searchUrl.length < 150, "compact url length");

  console.log("All searchUrl tests passed.");
}

if (typeof process !== "undefined") {
  runSearchUrlTests();
}
