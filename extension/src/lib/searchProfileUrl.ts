const INVALID_IN_SLUGS = new Set([
  "feed",
  "me",
  "pulse",
  "company",
  "jobs",
  "learning",
  "pub",
  "posts",
  "help",
  "legal",
]);

export interface SerpCandidate {
  url: string;
  context: string;
}

export function buildLinkedInPeopleSearchUrl(
  fullName: string,
  company: string,
): string {
  const name = fullName.trim();
  const co = company.trim();
  const keywords = co ? `${name} ${co}` : name;
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(keywords)}`;
}

export function normalizeLinkedInProfileUrl(href: string): string | null {
  if (!href) return null;

  try {
    const url = new URL(href.trim(), "https://www.linkedin.com");
    const host = url.hostname.replace(/^www\./, "");
    if (host !== "linkedin.com") return null;

    const match = url.pathname.match(/^\/in\/([^/?#]+)/i);
    if (!match) return null;

    const slug = match[1].toLowerCase();
    if (INVALID_IN_SLUGS.has(slug)) return null;

    return `https://www.linkedin.com/in/${match[1]}/`;
  } catch {
    return null;
  }
}

export function extractSerpCandidatesFromHrefs(
  entries: { href: string; context: string }[],
): SerpCandidate[] {
  const seen = new Set<string>();
  const candidates: SerpCandidate[] = [];

  for (const entry of entries) {
    const url = normalizeLinkedInProfileUrl(entry.href);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    candidates.push({ url, context: entry.context });
  }

  return candidates;
}

function normalizeNameForMatch(fullName: string): string {
  return fullName.trim().toLowerCase().replace(/\s+/g, " ");
}

function contextMatchesName(context: string, fullName: string): boolean {
  const lower = context.toLowerCase();
  const normalized = normalizeNameForMatch(fullName);
  if (!normalized) return false;
  if (lower.includes(normalized)) return true;

  const parts = normalized.split(" ").filter(Boolean);
  if (parts.length < 2) return false;
  return lower.includes(parts[0]) && lower.includes(parts[parts.length - 1]);
}

export function pickBestProfileUrl(
  candidates: SerpCandidate[],
  fullName: string,
  company: string,
): string | null {
  if (candidates.length === 0) return null;

  const co = company.trim().toLowerCase();
  const withCompany = co
    ? candidates.filter((c) => c.context.toLowerCase().includes(co))
    : candidates;

  const pool = withCompany.length > 0 ? withCompany : candidates;
  const withName = pool.filter((c) => contextMatchesName(c.context, fullName));

  if (withName.length > 0) return withName[0].url;
  if (withCompany.length > 0) return withCompany[0].url;

  return candidates[0]?.url ?? null;
}

export function isLinkedInLoginPage(url: string, pageText: string): boolean {
  const lowerUrl = url.toLowerCase();
  if (
    lowerUrl.includes("/login") ||
    lowerUrl.includes("/authwall") ||
    lowerUrl.includes("/checkpoint/")
  ) {
    return true;
  }

  const lower = pageText.toLowerCase();
  return (
    lower.includes("sign in to linkedin") ||
    lower.includes("join linkedin") ||
    lower.includes("agree & join linkedin")
  );
}
