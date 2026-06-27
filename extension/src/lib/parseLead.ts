import type { LeadRow } from "./types";
import { extractPublicProfileUrlFromRoot } from "./publicProfileUrl";
import { queryFirst, SELECTORS } from "./selectors";

export function normalizeProfileUrl(href: string): string {
  try {
    const url = new URL(href, "https://www.linkedin.com");
    const path = url.pathname.replace(/\/+$/, "");

    const salesLead = path.match(/\/sales\/lead\/([^,/]+)/);
    if (salesLead) {
      return `https://www.linkedin.com/sales/lead/${salesLead[1]}`;
    }

    const profile = path.match(/\/in\/([^/]+)/);
    if (profile) {
      return `https://www.linkedin.com/in/${profile[1]}/`;
    }

    return url.origin + path;
  } catch {
    return href;
  }
}

export function normalizeCompanyUrl(href: string): string {
  try {
    const url = new URL(href, "https://www.linkedin.com");
    const path = url.pathname.replace(/\/+$/, "");

    const salesCompany = path.match(/\/sales\/company\/(\d+)/);
    if (salesCompany) {
      return `https://www.linkedin.com/sales/company/${salesCompany[1]}`;
    }

    const company = path.match(/\/company\/([^/]+)/);
    if (company) {
      return `https://www.linkedin.com/company/${company[1]}/`;
    }

    return url.origin + path;
  } catch {
    return href;
  }
}

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function getCardLines(card: Element): string[] {
  return (card.textContent ?? "")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function isSkippableLine(line: string): boolean {
  return (
    /^(1st|2nd|3rd\+?)$/i.test(line) ||
    /mutual connection/i.test(line) ||
    /shared education/i.test(line) ||
    /^(connect|message|save|more)$/i.test(line) ||
    /^\d+\s+(year|month|yr|mo)/i.test(line) ||
    /\b(is reachable|is not reachable|was last active|viewed your profile|is away)\b/i.test(
      line,
    )
  );
}

export function sanitizePersonName(raw: string): string {
  let name = raw.replace(/\s+/g, " ").trim();
  if (!name) return "";

  const suffixPatterns = [
    /\s+is\s+not\s+reachable$/i,
    /\s+is\s+reachable$/i,
    /\s+was\s+last\s+active\b.*$/i,
    /\s+viewed\s+your\s+profile\b.*$/i,
    /\s+is\s+away$/i,
  ];

  for (const pattern of suffixPatterns) {
    name = name.replace(pattern, "").trim();
  }

  return name;
}

function lineMatchesName(line: string, name: string): boolean {
  if (!name) return false;
  if (line === name) return true;
  return sanitizePersonName(line) === name;
}

function isLocationLine(line: string): boolean {
  return (
    /,\s*[A-Za-z]/.test(line) &&
    /\b(United Kingdom|United States|Area|England|Texas|California|London)\b/i.test(
      line,
    )
  );
}

export function findProfileLink(card: Element): HTMLAnchorElement | null {
  const named = card.querySelector(
    'a[data-view-name="search-results-lead-name"][href*="/sales/lead/"]',
  );
  if (named instanceof HTMLAnchorElement && named.href) return named;

  const nameEl = card.querySelector('[data-anonymize="person-name"]');
  if (nameEl) {
    const parentLink = nameEl.closest("a");
    if (
      parentLink instanceof HTMLAnchorElement &&
      parentLink.href.includes("/sales/lead/")
    ) {
      return parentLink;
    }
  }

  const namedFallback = queryFirst(card, SELECTORS.leadName);
  if (
    namedFallback instanceof HTMLAnchorElement &&
    namedFallback.href.includes("/sales/lead/")
  ) {
    return namedFallback;
  }

  const salesLinks = Array.from(
    card.querySelectorAll('a[href*="/sales/lead/"]'),
  ) as HTMLAnchorElement[];

  return salesLinks[0] ?? null;
}

export function extractPublicProfileUrl(
  card: Element,
  profileLink?: HTMLAnchorElement | null,
): string {
  return extractPublicProfileUrlFromRoot(card, profileLink ?? findProfileLink(card));
}

function extractFullName(card: Element, profileLink: HTMLAnchorElement): string {
  const fromNameEl = textOf(card.querySelector('[data-anonymize="person-name"]'));
  if (fromNameEl.length > 1) return sanitizePersonName(fromNameEl);

  const fromViewName = textOf(
    card.querySelector('[data-view-name="search-results-lead-name"]'),
  );
  if (fromViewName.length > 1) return sanitizePersonName(fromViewName);

  const fromLink =
    textOf(profileLink) ||
    profileLink.getAttribute("aria-label")?.trim() ||
    "";
  if (fromLink.length > 1) return sanitizePersonName(fromLink);

  return sanitizePersonName(textOf(queryFirst(card, SELECTORS.leadName)));
}

function extractConnectionDegree(card: Element): string {
  const text = card.textContent ?? "";
  const match = text.match(/\b(1st|2nd|3rd\+?)\b/);
  return match?.[1] ?? "";
}

function extractEducation(card: Element): string {
  const eduEl = card.querySelector(
    '[data-view-name*="education" i], [data-anonymize="education"]',
  );
  const eduText = textOf(eduEl);
  if (eduText && !/shared education/i.test(eduText)) return eduText;

  const lines = getCardLines(card);
  for (const line of lines) {
    if (/shared education/i.test(line)) continue;
    if (
      /\b(University|College|School|Institute|Academy)\b/i.test(line) &&
      line.length < 120
    ) {
      return line;
    }
  }
  return "";
}

function findCompanyLink(card: Element): HTMLAnchorElement | null {
  for (const selector of SELECTORS.leadCompany) {
    const el = card.querySelector(selector);
    if (el instanceof HTMLAnchorElement && el.href) return el;
  }

  const fallback = card.querySelector(
    'a[href*="/sales/company/"], a[href*="/company/"]',
  );
  return fallback instanceof HTMLAnchorElement ? fallback : null;
}

function extractCompanyInfo(
  card: Element,
  name: string,
  headline: string,
): { company: string; companyUrl: string } {
  const companyLink = findCompanyLink(card);
  if (companyLink) {
    const companyName = textOf(companyLink);
    if (companyName) {
      return {
        company: companyName,
        companyUrl: normalizeCompanyUrl(companyLink.href),
      };
    }
  }

  const companyEl = queryFirst(card, SELECTORS.leadCompany);
  const companyText = textOf(companyEl);
  if (companyText) {
    return { company: companyText, companyUrl: "" };
  }

  const lines = getCardLines(card);

  for (const line of lines) {
    const current = line.match(/^Current:\s*(.+)$/i);
    if (current) {
      return { company: current[1].trim(), companyUrl: "" };
    }
  }

  for (const line of lines) {
    const atMatch = line.match(/\bat\s+(.+)$/i);
    if (atMatch && line !== headline) {
      return { company: atMatch[1].trim(), companyUrl: "" };
    }
  }

  for (const line of lines) {
    const tenureMatch = line.match(/^(.+?)\s*·\s*\d+/);
    if (
      tenureMatch &&
      !isSkippableLine(line) &&
      !isLocationLine(line) &&
      line !== name &&
      line !== headline
    ) {
      return { company: tenureMatch[1].trim(), companyUrl: "" };
    }
  }

  let foundHeadline = false;
  for (const line of lines) {
    if (lineMatchesName(line, name) || isSkippableLine(line)) continue;
    if (line === headline) {
      foundHeadline = true;
      continue;
    }
    if (foundHeadline && line !== headline && !isLocationLine(line)) {
      const tenureMatch = line.match(/^(.+?)\s*·\s*.+$/);
      const candidate = (tenureMatch ? tenureMatch[1] : line).trim();
      if (candidate.length > 1 && candidate.length < 100) {
        return { company: candidate, companyUrl: "" };
      }
    }
  }

  return { company: "", companyUrl: "" };
}

function extractHeadline(card: Element, name: string, company: string): string {
  const titleEl = queryFirst(card, SELECTORS.leadTitle);
  const titleText = textOf(titleEl);
  if (titleText) return titleText;

  const lines = getCardLines(card);

  for (const line of lines) {
    if (lineMatchesName(line, name) || line === company) continue;
    if (isSkippableLine(line)) continue;
    if (isLocationLine(line)) continue;
    if (/^Current:/i.test(line)) continue;
    if (line.length > 5 && line.length < 200) return line;
  }
  return "";
}

function extractLocation(
  card: Element,
  name: string,
  headline: string,
  company: string,
): string {
  const locEl = queryFirst(card, SELECTORS.leadLocation);
  const locText = textOf(locEl);
  if (locText) return locText;

  const lines = getCardLines(card);

  for (const line of lines) {
    if (lineMatchesName(line, name) || line === headline || line === company) continue;
    if (isSkippableLine(line)) continue;
    if (/^Current:/i.test(line)) continue;
    if (isLocationLine(line)) return line;
    if (/,/.test(line) && line.length < 100) return line;
  }
  return "";
}

export function parseLeadCard(
  card: Element,
  searchUrl: string,
  searchId: string,
  pageNumber: number,
): LeadRow | null {
  const profileLink = findProfileLink(card);
  if (!profileLink?.href) return null;

  const profileUrl = normalizeProfileUrl(profileLink.href);
  const fullName = extractFullName(card, profileLink);
  if (!fullName || fullName.length < 2) return null;

  const { company, companyUrl } = extractCompanyInfo(card, fullName, "");
  const headline = extractHeadline(card, fullName, company);
  const companyInfo = company
    ? { company, companyUrl }
    : extractCompanyInfo(card, fullName, headline);
  const location = extractLocation(
    card,
    fullName,
    headline,
    companyInfo.company,
  );

  return {
    full_name: fullName,
    headline,
    company: companyInfo.company,
    company_url: companyInfo.companyUrl,
    location,
    profile_url: profileUrl,
    public_profile_url: extractPublicProfileUrl(card, profileLink),
    connection_degree: extractConnectionDegree(card),
    education: extractEducation(card),
    search_id: searchId,
    search_url: searchUrl,
    page_number: pageNumber,
    scraped_at: new Date().toISOString(),
  };
}

export function fingerprintCards(cards: Element[]): string {
  return cards
    .slice(0, 5)
    .map((c) => {
      const link = findProfileLink(c);
      return link ? normalizeProfileUrl(link.href) : c.textContent?.slice(0, 40) ?? "";
    })
    .join("|");
}
