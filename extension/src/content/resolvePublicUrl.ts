import {
  extractLeadIdFromProfileUrl,
  extractPublicProfileUrlFromRoot,
  isValidPanelRoot,
  panelContainsLead,
} from "../lib/publicProfileUrl";
import { findProfileLink, normalizeProfileUrl } from "../lib/parseLead";
import { queryFirst } from "../lib/selectors";
import { collectAllLeadCards } from "./collectCards";

const DEBUG_RESOLVE =
  typeof localStorage !== "undefined" &&
  localStorage.getItem("salesNavExportDebugResolve") === "1";

const PANEL_SELECTORS = [
  '[data-sn-view-name="lead-panel"]',
  '[data-sn-view-name="profile-panel"]',
  'aside[aria-label*="lead" i]',
  'aside[aria-label*="profile" i]',
  ".lead-sidesheet",
  '[class*="lead-panel"]',
  '[class*="sidesheet"]',
];

const CLOSE_SELECTORS = [
  'button[aria-label="Dismiss"]',
  'button[aria-label="Close"]',
  'button[data-control-name="overlay.close"]',
  '[data-sn-view-name="lead-panel"] button[aria-label*="close" i]',
  '[data-sn-view-name="profile-panel"] button[aria-label*="close" i]',
  '[class*="sidesheet"] button[aria-label*="close" i]',
  '[class*="sidesheet"] button[aria-label="Dismiss"]',
];

const PANEL_PUBLIC_URL_POLL_MS = 5000;
const PANEL_OPEN_FAST_MS = 3000;
const PANEL_OPEN_TIMEOUT_MS = 8000;
const PANEL_CLOSE_TIMEOUT_MS = 2000;
const NAV_RECOVERY_TIMEOUT_MS = 3000;
const MIN_VISIBLE_PX = 20;

export interface ResolveDiagnostics {
  profileUrl: string;
  fullName: string;
  matchedSelector: string;
  panelFoundMs: number;
  urlFoundMs: number;
  inLinkCount: number;
  hrefSamples: string[];
  panelVisibleAfterClose: boolean;
  usedCardShortcut: boolean;
  usedFullProfileFallback: boolean;
  clickRetries: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function debugLog(message: string, data?: Record<string, unknown>): void {
  if (!DEBUG_RESOLVE) return;
  if (data) {
    console.debug(`[SalesNavExport:resolve] ${message}`, data);
  } else {
    console.debug(`[SalesNavExport:resolve] ${message}`);
  }
}

function isVisibleElement(el: Element, minPx = MIN_VISIBLE_PX): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width < minPx || rect.height < minPx) return false;

  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  if (el.getAttribute("aria-hidden") === "true") return false;

  return true;
}

interface PanelCandidate {
  panel: Element;
  matchedSelector: string;
  area: number;
  containsLead: boolean;
}

function collectPanelCandidates(
  leadId: string,
  fullName: string,
): PanelCandidate[] {
  const candidates: PanelCandidate[] = [];

  for (const selector of PANEL_SELECTORS) {
    const panels = document.querySelectorAll(selector);
    for (const panel of panels) {
      if (!isVisibleElement(panel) || !isValidPanelRoot(panel)) continue;
      const rect = panel.getBoundingClientRect();
      candidates.push({
        panel,
        matchedSelector: selector,
        area: rect.width * rect.height,
        containsLead: panelContainsLead(panel, leadId, fullName),
      });
    }
  }

  return candidates;
}

function pickBestPanel(
  candidates: PanelCandidate[],
  requireLeadContent: boolean,
): PanelCandidate | null {
  const pool = requireLeadContent
    ? candidates.filter((c) => c.containsLead)
    : candidates;

  if (pool.length === 0) return null;

  return pool.reduce((best, current) =>
    current.area > best.area ? current : best,
  );
}

function findValidatedPanel(
  leadId: string,
  fullName: string,
): PanelCandidate | null {
  return pickBestPanel(collectPanelCandidates(leadId, fullName), true);
}

function findAnyOpenPanel(): PanelCandidate | null {
  const candidates = collectPanelCandidates("", "").filter((c) =>
    isValidPanelRoot(c.panel),
  );
  return pickBestPanel(candidates, false);
}

function collectHrefSamples(panel: Element, limit = 20): string[] {
  return Array.from(panel.querySelectorAll("a[href]"))
    .slice(0, limit)
    .map((a) => (a as HTMLAnchorElement).href);
}

function getScrollablePanelArea(panel: Element): HTMLElement {
  const scrollable = panel.querySelector<HTMLElement>(
    '[class*="scroll"], [style*="overflow"]',
  );
  return scrollable && scrollable.scrollHeight > scrollable.clientHeight + 20
    ? scrollable
    : panel instanceof HTMLElement
      ? panel
      : (panel as HTMLElement);
}

function isOnPeopleSearchPage(): boolean {
  return window.location.pathname.includes("/sales/search/people");
}

async function recoverToSearchPageIfNeeded(): Promise<void> {
  if (isOnPeopleSearchPage()) return;

  debugLog("recover_navigation", { url: window.location.href });
  window.history.back();

  const start = Date.now();
  while (Date.now() - start < NAV_RECOVERY_TIMEOUT_MS) {
    await sleep(150);
    if (isOnPeopleSearchPage()) return;
  }
}

function dispatchSafeClick(target: HTMLElement): void {
  const blockNav = (e: Event) => e.preventDefault();
  target.addEventListener("click", blockNav, { capture: true, once: true });
  target.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, view: window }),
  );
}

async function scrollPanelToHuntLinks(panel: Element): Promise<void> {
  const area = getScrollablePanelArea(panel);
  const positions = [0, area.scrollHeight / 2, area.scrollHeight];
  for (const top of positions) {
    area.scrollTop = top;
    await sleep(200);
  }
  area.scrollTop = 0;
}

async function pollPublicUrlInPanel(
  leadId: string,
  fullName: string,
  salesLeadLink: HTMLAnchorElement | null,
  timeoutMs: number,
): Promise<{ url: string; panel: Element | null }> {
  const start = Date.now();
  let lastPanel: Element | null = null;

  while (Date.now() - start < timeoutMs) {
    const match = findValidatedPanel(leadId, fullName);
    if (match) {
      lastPanel = match.panel;
      const url = extractPublicProfileUrlFromRoot(match.panel, salesLeadLink);
      if (url) return { url, panel: match.panel };
    }
    await sleep(200);
  }

  return { url: "", panel: lastPanel };
}

async function waitForPanelWithLead(
  leadId: string,
  fullName: string,
  timeoutMs: number,
): Promise<{ panel: Element; matchedSelector: string; panelFoundMs: number }> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const match = findValidatedPanel(leadId, fullName);
    if (match) {
      debugLog("panel_matched", {
        selector: match.matchedSelector,
        panelFoundMs: Date.now() - start,
      });
      return {
        panel: match.panel,
        matchedSelector: match.matchedSelector,
        panelFoundMs: Date.now() - start,
      };
    }
    await sleep(150);
  }

  throw new Error("Lead panel did not open");
}

async function closePanel(): Promise<void> {
  for (const selector of CLOSE_SELECTORS) {
    const buttons = document.querySelectorAll<HTMLButtonElement>(selector);
    for (const btn of buttons) {
      if (!isVisibleElement(btn, 1)) continue;
      btn.click();
      await sleep(250);
      if (!findAnyOpenPanel()) return;
    }
  }

  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await sleep(250);
}

async function closePanelIfOpen(): Promise<boolean> {
  if (!findAnyOpenPanel()) return true;

  await closePanel();

  const start = Date.now();
  while (Date.now() - start < PANEL_CLOSE_TIMEOUT_MS) {
    if (!findAnyOpenPanel()) return true;
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await sleep(150);
  }

  return !findAnyOpenPanel();
}

async function clickNameLink(nameLink: HTMLAnchorElement): Promise<void> {
  nameLink.scrollIntoView({ block: "center", behavior: "auto" });
  await sleep(200);
  dispatchSafeClick(nameLink);
  await sleep(300);
  await recoverToSearchPageIfNeeded();
}

async function clickLeadCard(card: Element): Promise<void> {
  const cardRow =
    card.closest('[data-x-search-result="LEAD"]') ??
    card.closest("li") ??
    card;
  if (!(cardRow instanceof HTMLElement)) return;

  cardRow.scrollIntoView({ block: "center", behavior: "auto" });
  await sleep(200);
  dispatchSafeClick(cardRow);
  await sleep(300);
  await recoverToSearchPageIfNeeded();
}

async function openPanelForLead(
  nameLink: HTMLAnchorElement,
  card: Element,
  leadId: string,
  fullName: string,
): Promise<{
  panel: Element;
  matchedSelector: string;
  panelFoundMs: number;
  clickRetries: number;
}> {
  const openStart = Date.now();
  let clickRetries = 0;

  await clickNameLink(nameLink);

  try {
    const opened = await waitForPanelWithLead(
      leadId,
      fullName,
      PANEL_OPEN_FAST_MS,
    );
    return { ...opened, clickRetries };
  } catch {
    clickRetries = 1;
    await closePanelIfOpen();
    await recoverToSearchPageIfNeeded();
    await clickLeadCard(card);

    const remaining = Math.max(
      1000,
      PANEL_OPEN_TIMEOUT_MS - (Date.now() - openStart),
    );
    const opened = await waitForPanelWithLead(leadId, fullName, remaining);
    return { ...opened, clickRetries };
  }
}

async function findCardForProfile(profileUrl: string): Promise<Element | null> {
  const normalized = normalizeProfileUrl(profileUrl);
  const leadId = normalized.split("/").pop() ?? "";

  const directLink = document.querySelector<HTMLAnchorElement>(
    `a[href*="/sales/lead/${leadId}"], a[href*="${leadId}"]`,
  );
  if (directLink) {
    const card =
      directLink.closest('[data-x-search-result="LEAD"]') ??
      directLink.closest("li") ??
      directLink.closest('[class*="result"]');
    if (card) return card;
  }

  const cards = await collectAllLeadCards();
  for (const card of cards) {
    const link = findProfileLink(card);
    if (link && normalizeProfileUrl(link.href) === normalized) {
      return card;
    }
  }

  return null;
}

function buildDiagnostics(
  base: Omit<
    ResolveDiagnostics,
    | "inLinkCount"
    | "hrefSamples"
    | "panelVisibleAfterClose"
    | "usedFullProfileFallback"
  >,
  panel: Element | null,
  panelClosed: boolean,
  usedFullProfileFallback: boolean,
): ResolveDiagnostics {
  return {
    ...base,
    inLinkCount: panel?.querySelectorAll('a[href*="/in/"]').length ?? 0,
    hrefSamples: panel ? collectHrefSamples(panel) : [],
    panelVisibleAfterClose: !panelClosed,
    usedFullProfileFallback,
  };
}

export interface ResolvePublicUrlResult {
  public_profile_url: string;
  error?: string;
  diagnostics?: ResolveDiagnostics;
}

export async function resolvePublicUrl(
  profileUrl: string,
  fullName: string,
): Promise<ResolvePublicUrlResult> {
  await recoverToSearchPageIfNeeded();

  const leadId = extractLeadIdFromProfileUrl(profileUrl);
  const card = await findCardForProfile(profileUrl);
  if (!card) {
    return {
      public_profile_url: "",
      error: `Lead card not found on page for ${fullName || profileUrl}`,
    };
  }

  const nameLink =
    findProfileLink(card) ??
    queryFirst(card, [
      'a[data-control-name="view_lead_panel_via_search_lead_name"]',
      'a[data-control-name="view_lead_via_search_lead_name"]',
      'a[href*="/sales/lead/"]',
    ]);

  if (!(nameLink instanceof HTMLAnchorElement)) {
    return {
      public_profile_url: "",
      error: `No clickable profile link for ${fullName || profileUrl}`,
    };
  }

  const cardUrl = extractPublicProfileUrlFromRoot(card, nameLink);
  if (cardUrl) {
    debugLog("card_shortcut", { fullName, cardUrl });
    return {
      public_profile_url: cardUrl,
      diagnostics: buildDiagnostics(
        {
          profileUrl,
          fullName,
          matchedSelector: "card",
          panelFoundMs: 0,
          urlFoundMs: 0,
          usedCardShortcut: true,
          clickRetries: 0,
        },
        card,
        true,
        false,
      ),
    };
  }

  if (findAnyOpenPanel()) {
    await closePanelIfOpen();
  }

  const clickAt = Date.now();
  let matchedSelector = "";
  let panelFoundMs = 0;
  let clickRetries = 0;
  let panel: Element | null = null;

  try {
    const opened = await openPanelForLead(nameLink, card, leadId, fullName);
    panel = opened.panel;
    matchedSelector = opened.matchedSelector;
    panelFoundMs = opened.panelFoundMs;
    clickRetries = opened.clickRetries;

    let pollResult = await pollPublicUrlInPanel(
      leadId,
      fullName,
      nameLink,
      PANEL_PUBLIC_URL_POLL_MS,
    );
    let publicUrl = pollResult.url;
    if (pollResult.panel) panel = pollResult.panel;

    if (!publicUrl) {
      debugLog("poll_timeout", { fullName, panelFoundMs });
      await scrollPanelToHuntLinks(panel);
      pollResult = await pollPublicUrlInPanel(leadId, fullName, nameLink, 1500);
      publicUrl = pollResult.url;
      if (pollResult.panel) panel = pollResult.panel;
    }

    const urlFoundMs = Date.now() - clickAt;
    const panelClosed = await closePanelIfOpen();
    await recoverToSearchPageIfNeeded();

    const diagnostics = buildDiagnostics(
      {
        profileUrl,
        fullName,
        matchedSelector,
        panelFoundMs,
        urlFoundMs,
        usedCardShortcut: false,
        clickRetries,
      },
      panel,
      panelClosed,
      false,
    );

    debugLog("resolve complete", diagnostics as unknown as Record<string, unknown>);

    if (!publicUrl) {
      debugLog("skip_no_in_url", {
        hrefSamples: diagnostics.hrefSamples.slice(0, 5),
        inLinkCount: diagnostics.inLinkCount,
      });
      return {
        public_profile_url: "",
        error: `No public /in/ URL in panel for ${fullName || profileUrl}`,
        diagnostics,
      };
    }

    return { public_profile_url: publicUrl, diagnostics };
  } catch (err) {
    await closePanelIfOpen();
    await recoverToSearchPageIfNeeded();
    debugLog("resolve failed", {
      profileUrl,
      fullName,
      error: (err as Error).message,
      elapsedMs: Date.now() - clickAt,
      clickRetries,
    });

    return {
      public_profile_url: "",
      error: (err as Error).message ?? "Failed to open lead panel",
      diagnostics: buildDiagnostics(
        {
          profileUrl,
          fullName,
          matchedSelector,
          panelFoundMs,
          urlFoundMs: Date.now() - clickAt,
          usedCardShortcut: false,
          clickRetries,
        },
        panel,
        false,
        false,
      ),
    };
  } finally {
    await recoverToSearchPageIfNeeded();
  }
}
