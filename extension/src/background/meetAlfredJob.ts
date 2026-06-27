import { csvToDataUrl } from "../lib/csv";
import {
  buildMeetAlfredFilename,
  buildSkippedFilename,
  leadToMeetAlfredRow,
  meetAlfredRowsToCsv,
  skippedLeadRow,
  skippedRowsToCsv,
  type MeetAlfredRow,
  type SkippedLeadRow,
} from "../lib/meetAlfredCsv";
import type {
  ExportSettings,
  LeadRow,
  MeetAlfredJobState,
  MeetAlfredProgress,
  MessageResponse,
  ScrapePageResult,
} from "../lib/types";
import {
  DEFAULT_MAX_PAGES,
  DEFAULT_PAGE_DELAY_MS,
  MEET_ALFRED_LEAD_DELAY_MS,
  MEET_ALFRED_PAGE_DELAY_MS,
  MEET_ALFRED_STORAGE_KEY,
  STORAGE_KEY,
} from "../lib/types";
import { linkedinSearchFallback } from "./linkedinSearchFallback";

let activeJob: MeetAlfredJobState | null = null;
let cancelRequested = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getActiveTabId(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab found");
  return tab.id;
}

async function sendToTab<T>(tabId: number, message: unknown): Promise<T> {
  const response = (await chrome.tabs.sendMessage(
    tabId,
    message,
  )) as MessageResponse<T>;

  if (!response?.ok) {
    throw new Error(response?.error ?? "Content script did not respond");
  }
  return response.data;
}

async function saveJob(state: MeetAlfredJobState): Promise<void> {
  activeJob = state;
  await chrome.storage.session.set({ [MEET_ALFRED_STORAGE_KEY]: state });
  await broadcastProgress(state);
}

async function loadJob(): Promise<MeetAlfredJobState | null> {
  if (activeJob) return activeJob;
  const stored = await chrome.storage.session.get(MEET_ALFRED_STORAGE_KEY);
  const job = stored[MEET_ALFRED_STORAGE_KEY] as MeetAlfredJobState | undefined;
  activeJob = job ?? null;
  return activeJob;
}

function estimatePages(
  totalResults: number | null,
  maxPages: number,
): number | null {
  if (!totalResults) return null;
  return Math.min(Math.ceil(totalResults / 25), maxPages);
}

function toProgress(state: MeetAlfredJobState): MeetAlfredProgress {
  return {
    status: state.status,
    currentPage: state.currentPage,
    estimatedPages: estimatePages(state.totalResults, state.maxPages),
    rowsCollected: state.meetAlfredRows.length + state.skippedRows.length,
    resolvedCount: state.meetAlfredRows.length,
    skippedCount: state.skippedRows.length,
    totalResults: state.totalResults,
    searchUrl: state.searchUrl,
    error: state.error,
  };
}

async function broadcastProgress(state: MeetAlfredJobState): Promise<void> {
  const progress = toProgress(state);
  try {
    await chrome.runtime.sendMessage({
      type: "MEET_ALFRED_PROGRESS",
      progress,
    });
  } catch {
    // popup may be closed
  }
}

async function downloadMeetAlfredExports(
  rows: MeetAlfredRow[],
  skipped: SkippedLeadRow[],
  searchLabel: string,
): Promise<void> {
  if (rows.length > 0) {
    const csv = meetAlfredRowsToCsv(rows);
    const filename = buildMeetAlfredFilename(searchLabel);
    await chrome.downloads.download({
      url: csvToDataUrl(csv),
      filename,
      saveAs: false,
    });
  }

  if (skipped.length > 0) {
    const csv = skippedRowsToCsv(skipped);
    const filename = buildSkippedFilename(searchLabel);
    await chrome.downloads.download({
      url: csvToDataUrl(csv),
      filename,
      saveAs: false,
    });
  }
}

function dedupePending(leads: LeadRow[], seen: Set<string>): LeadRow[] {
  return leads.filter((lead) => {
    if (seen.has(lead.profile_url)) return false;
    seen.add(lead.profile_url);
    return true;
  });
}

function shouldTrySearchFallback(error?: string): boolean {
  return !!error?.includes("No public /in/ URL in panel");
}

async function ensureSearchTabBeforeResolve(
  tabId: number,
  searchUrl: string,
): Promise<void> {
  const tab = await chrome.tabs.get(tabId);
  const url = tab.url?.split("#")[0] ?? "";
  if (url.includes("/sales/search/people")) return;

  await chrome.tabs.update(tabId, { url: searchUrl });
  const start = Date.now();
  while (Date.now() - start < 15000) {
    await sleep(200);
    const updated = await chrome.tabs.get(tabId);
    const current = updated.url?.split("#")[0] ?? "";
    if (current.includes("/sales/search/people")) {
      await sleep(800);
      return;
    }
  }
  throw new Error("Sales Navigator search tab did not recover");
}

async function resolvePendingLeads(
  state: MeetAlfredJobState,
): Promise<MeetAlfredJobState> {
  while (
    state.pendingResolveIndex < state.pendingLeads.length &&
    !cancelRequested
  ) {
    const lead = state.pendingLeads[state.pendingResolveIndex];
    state.pendingResolveIndex++;
    state.updatedAt = new Date().toISOString();
    await saveJob(state);

    await ensureSearchTabBeforeResolve(state.tabId, state.searchUrl);

    const result = await sendToTab<{
      public_profile_url: string;
      error?: string;
      diagnostics?: {
        matchedSelector: string;
        inLinkCount: number;
        panelFoundMs: number;
        clickRetries: number;
        usedCardShortcut: boolean;
        hrefSamples: string[];
      };
    }>(state.tabId, {
      type: "RESOLVE_PUBLIC_URL",
      profileUrl: lead.profile_url,
      fullName: lead.full_name,
    });

    let publicUrl = result.public_profile_url;
    let skipReason = result.error ?? "Could not resolve public profile URL";
    let resolveSource: "panel" | "linkedin" | "skipped" = "panel";

    if (!publicUrl && !cancelRequested && shouldTrySearchFallback(result.error)) {
      const linkedin = await linkedinSearchFallback(
        lead.full_name,
        lead.company,
      );
      if (linkedin.public_profile_url) {
        publicUrl = linkedin.public_profile_url;
      } else {
        resolveSource = "linkedin";
        if (linkedin.error) {
          skipReason = linkedin.error;
        }
      }
    }

    if (publicUrl) {
      state.meetAlfredRows.push(leadToMeetAlfredRow(lead, publicUrl));
    } else {
      state.skippedRows.push(
        skippedLeadRow(
          lead,
          skipReason,
          result.diagnostics
            ? {
                matchedSelector: result.diagnostics.matchedSelector,
                inLinkCount: result.diagnostics.inLinkCount,
                panelFoundMs: result.diagnostics.panelFoundMs,
                clickRetries: result.diagnostics.clickRetries,
                usedCardShortcut: result.diagnostics.usedCardShortcut,
                hrefSamples: result.diagnostics.hrefSamples,
              }
            : undefined,
          resolveSource,
        ),
      );
    }

    state.updatedAt = new Date().toISOString();
    await saveJob(state);

    if (cancelRequested) break;
    await sleep(state.leadDelayMs);
  }

  state.pendingLeads = [];
  state.pendingResolveIndex = 0;
  return state;
}

async function runMeetAlfredExport(
  tabId: number,
  settings: ExportSettings,
  resumeState?: MeetAlfredJobState,
): Promise<void> {
  cancelRequested = false;

  const tab = await chrome.tabs.get(tabId);
  const searchUrl = tab.url?.split("#")[0] ?? "";

  if (!searchUrl.includes("/sales/search/people")) {
    throw new Error("Active tab is not a Sales Navigator people search page");
  }

  const seen = new Set<string>(
    resumeState?.seenProfileUrls ?? [],
  );

  let state: MeetAlfredJobState = resumeState ?? {
    status: "running",
    tabId,
    searchUrl,
    searchLabel: settings.searchLabel,
    maxPages: settings.maxPages,
    pageDelayMs: settings.pageDelayMs,
    leadDelayMs: MEET_ALFRED_LEAD_DELAY_MS,
    meetAlfredRows: [],
    skippedRows: [],
    seenProfileUrls: [],
    currentPage: 1,
    totalResults: null,
    lastPageFingerprint: "",
    pendingLeads: [],
    pendingResolveIndex: 0,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  state.status = "running";
  state.tabId = tabId;
  await saveJob(state);

  if (
    resumeState &&
    resumeState.pendingLeads.length > resumeState.pendingResolveIndex
  ) {
    state = await resolvePendingLeads(state);
    if (cancelRequested) {
      state.status = "cancelled";
      state.updatedAt = new Date().toISOString();
      await saveJob(state);
      return;
    }
  } else if (
    resumeState &&
    (resumeState.meetAlfredRows.length > 0 || resumeState.skippedRows.length > 0)
  ) {
    const info = await sendToTab<ScrapePageResult>(tabId, {
      type: "GET_PAGE_INFO",
    });
    if (info.hasNextPage) {
      await sendToTab<ScrapePageResult>(tabId, { type: "GO_TO_NEXT_PAGE" });
      await sleep(state.pageDelayMs);
    }
  }

  let pagesProcessedOnThisRun = 0;
  const startPage = state.currentPage;

  while (!cancelRequested) {
    const pageResult = await sendToTab<ScrapePageResult>(tabId, {
      type: "SCRAPE_PAGE",
      searchUrl: state.searchUrl,
    });

    if (!pageResult.isPeopleSearch) {
      throw new Error("Not on a Sales Navigator people search page");
    }

    if (
      pageResult.pageFingerprint &&
      pageResult.pageFingerprint === state.lastPageFingerprint &&
      pagesProcessedOnThisRun > 0
    ) {
      break;
    }

    const newLeads = dedupePending(pageResult.rows, seen);
    state.pendingLeads = newLeads;
    state.pendingResolveIndex = 0;
    state.seenProfileUrls = Array.from(seen);
    state.currentPage = pageResult.currentPage;
    state.totalResults = pageResult.totalResults ?? state.totalResults;
    state.lastPageFingerprint = pageResult.pageFingerprint;
    if (pageResult.rows[0]?.search_url) {
      state.searchUrl = pageResult.rows[0].search_url;
    }
    state.updatedAt = new Date().toISOString();
    pagesProcessedOnThisRun++;

    await saveJob(state);
    state = await resolvePendingLeads(state);

    if (cancelRequested) break;

    const reachedPageCap =
      pageResult.currentPage - startPage + 1 >= state.maxPages;
    const resolvedTotal = state.meetAlfredRows.length + state.skippedRows.length;
    const reachedTotal =
      state.totalResults !== null && resolvedTotal >= state.totalResults;

    if (!pageResult.hasNextPage || reachedPageCap || reachedTotal) {
      break;
    }

    await sleep(MEET_ALFRED_PAGE_DELAY_MS);
    if (cancelRequested) break;

    await sendToTab<ScrapePageResult>(tabId, { type: "GO_TO_NEXT_PAGE" });
  }

  if (cancelRequested) {
    state.status = "cancelled";
    state.updatedAt = new Date().toISOString();
    await saveJob(state);
    return;
  }

  state.status = "completed";
  state.updatedAt = new Date().toISOString();
  await saveJob(state);
  await downloadMeetAlfredExports(
    state.meetAlfredRows,
    state.skippedRows,
    state.searchLabel,
  );
}

export function startMeetAlfredExport(
  settings: ExportSettings,
): Promise<MeetAlfredProgress | null> {
  if (activeJob?.status === "running") {
    return Promise.reject(new Error("A Meet Alfred export is already running"));
  }

  return getActiveTabId().then(async (tabId) => {
    const exportStored = await chrome.storage.session.get(STORAGE_KEY);
    const exportJob = exportStored[STORAGE_KEY] as { status: string } | undefined;
    if (exportJob?.status === "running") {
      throw new Error("A standard export is already running");
    }

    void runMeetAlfredExport(tabId, {
      searchLabel: settings.searchLabel,
      maxPages: settings.maxPages || DEFAULT_MAX_PAGES,
      pageDelayMs: settings.pageDelayMs || MEET_ALFRED_PAGE_DELAY_MS,
    }).catch(async (err: Error) => {
      const state = await loadJob();
      if (state) {
        state.status = "error";
        state.error = err.message;
        state.updatedAt = new Date().toISOString();
        await saveJob(state);
      }
    });
    return getMeetAlfredState();
  });
}

export function resumeMeetAlfredExport(): Promise<MeetAlfredProgress | null> {
  return loadJob().then(async (state) => {
    if (!state) throw new Error("No Meet Alfred export to resume");
    if (state.status === "running") {
      throw new Error("Meet Alfred export already running");
    }
    if (state.status === "completed") {
      throw new Error("Last Meet Alfred export already completed");
    }

    void runMeetAlfredExport(
      state.tabId,
      {
        searchLabel: state.searchLabel,
        maxPages: state.maxPages,
        pageDelayMs: state.pageDelayMs,
      },
      { ...state, status: "running" },
    ).catch(async (err: Error) => {
      const current = await loadJob();
      if (current) {
        current.status = "error";
        current.error = err.message;
        current.updatedAt = new Date().toISOString();
        await saveJob(current);
      }
    });
    return getMeetAlfredState();
  });
}

export async function cancelMeetAlfredExport(): Promise<void> {
  cancelRequested = true;
  const state = await loadJob();
  if (state && state.status === "running") {
    state.status = "cancelled";
    state.updatedAt = new Date().toISOString();
    await saveJob(state);
  }
}

export async function downloadMeetAlfredPartial(): Promise<void> {
  const state = await loadJob();
  if (
    !state ||
    (state.meetAlfredRows.length === 0 && state.skippedRows.length === 0)
  ) {
    throw new Error("No Meet Alfred rows available to download");
  }
  await downloadMeetAlfredExports(
    state.meetAlfredRows,
    state.skippedRows,
    state.searchLabel,
  );
}

export async function getMeetAlfredState(): Promise<MeetAlfredProgress | null> {
  const state = await loadJob();
  return state ? toProgress(state) : null;
}

export async function checkMeetAlfredTab(): Promise<{
  isPeopleSearch: boolean;
  totalResults: number | null;
  canResume: boolean;
  progress: MeetAlfredProgress | null;
}> {
  const tabId = await getActiveTabId();
  const progress = await getMeetAlfredState();

  try {
    const info = await sendToTab<ScrapePageResult>(tabId, {
      type: "GET_PAGE_INFO",
    });
    const canResume =
      !!progress &&
      (progress.status === "cancelled" || progress.status === "paused") &&
      progress.rowsCollected > 0;

    return {
      isPeopleSearch: info.isPeopleSearch,
      totalResults: info.totalResults,
      canResume,
      progress,
    };
  } catch {
    return {
      isPeopleSearch: false,
      totalResults: null,
      canResume: false,
      progress,
    };
  }
}
