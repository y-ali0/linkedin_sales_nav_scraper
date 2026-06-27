import {
  buildFilename,
  csvToDataUrl,
  mergeLeadRows,
  rowsToCsv,
} from "../lib/csv";
import type {
  ExportJobState,
  ExportProgress,
  ExportSettings,
  LeadRow,
  MessageResponse,
  ScrapePageResult,
} from "../lib/types";
import {
  DEFAULT_MAX_PAGES,
  DEFAULT_PAGE_DELAY_MS,
  MEET_ALFRED_STORAGE_KEY,
  STORAGE_KEY,
} from "../lib/types";

let activeJob: ExportJobState | null = null;
let cancelRequested = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getActiveTabId(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab found");
  return tab.id;
}

async function sendToTab<T>(
  tabId: number,
  message: unknown,
): Promise<T> {
  const response = (await chrome.tabs.sendMessage(
    tabId,
    message,
  )) as MessageResponse<T>;

  if (!response?.ok) {
    throw new Error(response?.error ?? "Content script did not respond");
  }
  return response.data;
}

async function saveJob(state: ExportJobState): Promise<void> {
  activeJob = state;
  await chrome.storage.session.set({ [STORAGE_KEY]: state });
  await broadcastProgress(state);
}

async function loadJob(): Promise<ExportJobState | null> {
  if (activeJob) return activeJob;
  const stored = await chrome.storage.session.get(STORAGE_KEY);
  const job = stored[STORAGE_KEY] as ExportJobState | undefined;
  activeJob = job ?? null;
  return activeJob;
}

function estimatePages(totalResults: number | null, maxPages: number): number | null {
  if (!totalResults) return null;
  return Math.min(Math.ceil(totalResults / 25), maxPages);
}

function toProgress(state: ExportJobState): ExportProgress {
  return {
    status: state.status,
    currentPage: state.currentPage,
    estimatedPages: estimatePages(state.totalResults, state.maxPages),
    rowsCollected: state.rows.length,
    totalResults: state.totalResults,
    searchUrl: state.searchUrl,
    error: state.error,
  };
}

async function broadcastProgress(state: ExportJobState): Promise<void> {
  const progress = toProgress(state);
  try {
    await chrome.runtime.sendMessage({ type: "PROGRESS_UPDATE", progress });
  } catch {
    // popup may be closed
  }
}

async function downloadRows(
  rows: LeadRow[],
  searchLabel: string,
): Promise<void> {
  const csv = rowsToCsv(rows);
  const filename = buildFilename(searchLabel);
  const url = csvToDataUrl(csv);
  await chrome.downloads.download({ url, filename, saveAs: false });
}

async function runExport(
  tabId: number,
  settings: ExportSettings,
  resumeState?: ExportJobState,
): Promise<void> {
  cancelRequested = false;

  const tab = await chrome.tabs.get(tabId);
  const searchUrl = tab.url?.split("#")[0] ?? "";

  if (!searchUrl.includes("/sales/search/people")) {
    throw new Error("Active tab is not a Sales Navigator people search page");
  }

  let state: ExportJobState = resumeState ?? {
    status: "running",
    tabId,
    searchUrl,
    searchLabel: settings.searchLabel,
    maxPages: settings.maxPages,
    pageDelayMs: settings.pageDelayMs,
    rows: [],
    seenProfileUrls: [],
    currentPage: 1,
    totalResults: null,
    lastPageFingerprint: "",
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  state.status = "running";
  await saveJob(state);

  if (resumeState && resumeState.rows.length > 0) {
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

    if (pageResult.pageFingerprint && pageResult.pageFingerprint === state.lastPageFingerprint && pagesProcessedOnThisRun > 0) {
      break;
    }

    state.rows = mergeLeadRows(state.rows, pageResult.rows);
    state.seenProfileUrls = state.rows.map((r) => r.profile_url);
    state.currentPage = pageResult.currentPage;
    state.totalResults = pageResult.totalResults ?? state.totalResults;
    state.lastPageFingerprint = pageResult.pageFingerprint;
    if (pageResult.rows[0]?.search_url) {
      state.searchUrl = pageResult.rows[0].search_url;
    }
    state.updatedAt = new Date().toISOString();
    pagesProcessedOnThisRun++;

    await saveJob(state);

    const reachedPageCap = pageResult.currentPage - startPage + 1 >= state.maxPages;
    const reachedTotal =
      state.totalResults !== null && state.rows.length >= state.totalResults;

    if (!pageResult.hasNextPage || reachedPageCap || reachedTotal) {
      break;
    }

    await sleep(state.pageDelayMs);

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
  await downloadRows(state.rows, state.searchLabel);
}

export function startExport(settings: ExportSettings): Promise<ExportProgress | null> {
  if (activeJob?.status === "running") {
    return Promise.reject(new Error("An export is already running"));
  }

  return getActiveTabId().then(async (tabId) => {
    const meetAlfredStored = await chrome.storage.session.get(
      MEET_ALFRED_STORAGE_KEY,
    );
    const meetAlfredJob = meetAlfredStored[MEET_ALFRED_STORAGE_KEY] as
      | { status: string }
      | undefined;
    if (meetAlfredJob?.status === "running") {
      throw new Error("A Meet Alfred export is already running");
    }

    void runExport(tabId, {
      searchLabel: settings.searchLabel,
      maxPages: settings.maxPages || DEFAULT_MAX_PAGES,
      pageDelayMs: settings.pageDelayMs || DEFAULT_PAGE_DELAY_MS,
    }).catch(async (err: Error) => {
      const state = await loadJob();
      if (state) {
        state.status = "error";
        state.error = err.message;
        state.updatedAt = new Date().toISOString();
        await saveJob(state);
      }
    });
    return getExportState();
  });
}

export function resumeExport(): Promise<ExportProgress | null> {
  return loadJob().then(async (state) => {
    if (!state) throw new Error("No export to resume");
    if (state.status === "running") throw new Error("Export already running");
    if (state.status === "completed") throw new Error("Last export already completed");

    void runExport(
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
    return getExportState();
  });
}

export async function cancelExport(): Promise<void> {
  cancelRequested = true;
  const state = await loadJob();
  if (state && state.status === "running") {
    state.status = "cancelled";
    state.updatedAt = new Date().toISOString();
    await saveJob(state);
  }
}

export async function downloadPartial(): Promise<void> {
  const state = await loadJob();
  if (!state || state.rows.length === 0) {
    throw new Error("No rows available to download");
  }
  await downloadRows(state.rows, state.searchLabel);
}

export async function getExportState(): Promise<ExportProgress | null> {
  const state = await loadJob();
  return state ? toProgress(state) : null;
}

export async function checkActiveTab(): Promise<{
  isPeopleSearch: boolean;
  totalResults: number | null;
  canResume: boolean;
  progress: ExportProgress | null;
}> {
  const tabId = await getActiveTabId();
  const progress = await getExportState();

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
