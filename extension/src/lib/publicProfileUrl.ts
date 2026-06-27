import { normalizeProfileUrl } from "./parseLead";

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

export function extractLeadIdFromProfileUrl(profileUrl: string): string {
  return normalizeProfileUrl(profileUrl).split("/").pop() ?? "";
}

/** Reject panel roots that are really the search results list wrapper. */
export function isValidPanelRoot(panel: Element): boolean {
  if (panel.matches("#search-results-container, [data-sn-view-name='search-results']")) {
    return false;
  }
  if (panel.querySelector('[data-x-search-result="LEAD"]')) {
    return false;
  }
  if (panel.querySelector("#search-results-container ol > li")) {
    return false;
  }
  return true;
}

function normalizeNameForMatch(fullName: string): string {
  let name = fullName.replace(/\s+/g, " ").trim();
  const suffixPatterns = [
    /\s+is\s+not\s+reachable$/i,
    /\s+is\s+reachable$/i,
    /\s+was\s+last\s+active\b.*$/i,
  ];
  for (const pattern of suffixPatterns) {
    name = name.replace(pattern, "").trim();
  }
  return name.replace(/,?\s*(CBE|CFA|MBA|PhD)\b/gi, "").trim();
}

function nameAppearsInPanel(panelText: string, fullName: string): boolean {
  const sanitized = normalizeNameForMatch(fullName);
  if (sanitized.length >= 2 && panelText.includes(sanitized)) return true;

  const parts = sanitized.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const firstLast = `${parts[0]} ${parts[parts.length - 1]}`;
    if (panelText.includes(firstLast)) return true;
  }

  if (parts[0]?.length >= 2 && panelText.includes(parts[0])) {
    return parts.length === 1;
  }

  return false;
}

/**
 * True when the panel DOM reflects the clicked lead (not a stale/previous panel).
 */
export function panelContainsLead(
  panel: Element,
  leadId: string,
  fullName: string,
): boolean {
  if (!isValidPanelRoot(panel)) return false;

  if (leadId) {
    const byLeadLink = panel.querySelector(
      `a[href*="/sales/lead/${leadId}"], a[href*="${leadId}"]`,
    );
    if (byLeadLink) return true;
  }

  const panelText = textOf(panel);
  if (fullName.trim().length >= 2 && nameAppearsInPanel(panelText, fullName)) {
    if (!leadId) return true;
    const byLeadLink = panel.querySelector(`a[href*="${leadId}"]`);
    if (byLeadLink) return true;
  }

  return false;
}

export function slugFromSalesLeadHref(href: string): string | null {
  try {
    const url = new URL(href, "https://www.linkedin.com");
    const match = url.pathname.match(/\/sales\/lead\/([^/]+)/);
    if (!match) return null;

    const segments = decodeURIComponent(match[1]).split(",");
    if (segments.length < 2) return null;

    const candidate = segments[1].trim();
    if (!candidate || /^ACw[A-Za-z0-9_-]+$/i.test(candidate)) return null;
    if (!/^[a-z0-9][a-z0-9-]{0,98}[a-z0-9]?$/i.test(candidate)) return null;

    return `https://www.linkedin.com/in/${candidate}/`;
  } catch {
    return null;
  }
}

function isUsableInLink(link: HTMLAnchorElement): boolean {
  const t = textOf(link);
  const aria = link.getAttribute("aria-label")?.trim() ?? "";
  const label = t || aria;

  if (!label || label.length > 100) return true;
  if (/mutual connection|profile photo/i.test(label)) return false;
  return true;
}

/**
 * Extract a public linkedin.com/in/ URL from any DOM subtree (search card or lead panel).
 */
export function extractPublicProfileUrlFromRoot(
  root: Element,
  salesLeadLink?: HTMLAnchorElement | null,
): string {
  const inLinks = Array.from(
    root.querySelectorAll('a[href*="/in/"]'),
  ) as HTMLAnchorElement[];

  for (const link of inLinks) {
    if (!isUsableInLink(link)) continue;
    const normalized = normalizeProfileUrl(link.href);
    if (normalized.includes("/in/")) return normalized;
  }

  const salesLinks = Array.from(
    root.querySelectorAll('a[href*="/sales/lead/"]'),
  ) as HTMLAnchorElement[];

  for (const link of salesLinks) {
    const fromLead = slugFromSalesLeadHref(link.href);
    if (fromLead) return fromLead;
  }

  if (salesLeadLink?.href) {
    const fromLead = slugFromSalesLeadHref(salesLeadLink.href);
    if (fromLead) return fromLead;
  }

  const attrs = ["data-entity-urn", "data-lead-id", "data-profile-urn"];
  for (const attr of attrs) {
    const value = root.getAttribute(attr);
    if (!value) continue;
    const inMatch = value.match(/\/in\/([^/,]+)/i);
    if (inMatch) {
      return `https://www.linkedin.com/in/${inMatch[1]}/`;
    }
  }

  return "";
}

export function scrapePublicUrlFromDocument(): string {
  const main =
    document.querySelector('[data-sn-view-name="lead-panel"]') ??
    document.querySelector("main") ??
    document.body;
  return extractPublicProfileUrlFromRoot(main);
}
