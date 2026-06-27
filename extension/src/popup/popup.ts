import type {
  BackgroundMessage,
  ExportProgress,
  MeetAlfredProgress,
  MessageResponse,
} from "../lib/types";
import { DEFAULT_MAX_PAGES } from "../lib/types";

const alertEl = document.getElementById("alert") as HTMLDivElement;
const pageStatusEl = document.getElementById("page-status") as HTMLElement;
const pageStatusText = document.getElementById("page-status-text") as HTMLParagraphElement;
const searchLabelInput = document.getElementById("search-label") as HTMLInputElement;
const maxPagesInput = document.getElementById("max-pages") as HTMLInputElement;
const progressSection = document.getElementById("progress-section") as HTMLElement;
const progressFill = document.getElementById("progress-fill") as HTMLDivElement;
const progressText = document.getElementById("progress-text") as HTMLParagraphElement;
const meetAlfredProgressSection = document.getElementById(
  "meet-alfred-progress-section",
) as HTMLElement;
const meetAlfredProgressFill = document.getElementById(
  "meet-alfred-progress-fill",
) as HTMLDivElement;
const meetAlfredProgressText = document.getElementById(
  "meet-alfred-progress-text",
) as HTMLParagraphElement;
const exportBtn = document.getElementById("export-btn") as HTMLButtonElement;
const meetAlfredBtn = document.getElementById("meet-alfred-btn") as HTMLButtonElement;
const cancelBtn = document.getElementById("cancel-btn") as HTMLButtonElement;
const meetAlfredCancelBtn = document.getElementById(
  "meet-alfred-cancel-btn",
) as HTMLButtonElement;
const resumeBtn = document.getElementById("resume-btn") as HTMLButtonElement;
const meetAlfredResumeBtn = document.getElementById(
  "meet-alfred-resume-btn",
) as HTMLButtonElement;
const partialBtn = document.getElementById("partial-btn") as HTMLButtonElement;
const meetAlfredPartialBtn = document.getElementById(
  "meet-alfred-partial-btn",
) as HTMLButtonElement;

let pollTimer: number | null = null;

function showAlert(message: string, type: "error" | "success" = "error"): void {
  alertEl.textContent = message;
  alertEl.className = `alert ${type}`;
  alertEl.classList.remove("hidden");
}

function hideAlert(): void {
  alertEl.classList.add("hidden");
}

async function sendBackground<T>(message: BackgroundMessage): Promise<T> {
  const response = (await chrome.runtime.sendMessage(
    message,
  )) as MessageResponse<T>;
  if (!response?.ok) {
    throw new Error(response?.error ?? "Background script unavailable");
  }
  return response.data;
}

function updateStandardProgressUI(progress: ExportProgress | null): void {
  if (!progress || progress.status === "idle") {
    progressSection.classList.add("hidden");
    return;
  }

  progressSection.classList.remove("hidden");

  const pagePart =
    progress.estimatedPages !== null
      ? `Page ${progress.currentPage} / ~${progress.estimatedPages}`
      : `Page ${progress.currentPage}`;

  const leadPart =
    progress.totalResults !== null
      ? `${progress.rowsCollected} / ${progress.totalResults} leads`
      : `${progress.rowsCollected} leads`;

  progressText.textContent = `${pagePart} · ${leadPart}`;

  const pct =
    progress.totalResults && progress.totalResults > 0
      ? Math.min(100, (progress.rowsCollected / progress.totalResults) * 100)
      : progress.estimatedPages
        ? Math.min(100, (progress.currentPage / progress.estimatedPages) * 100)
        : 10;

  progressFill.style.width = `${pct}%`;

  const running = progress.status === "running";
  exportBtn.disabled = running;
  cancelBtn.classList.toggle("hidden", !running);
  resumeBtn.classList.toggle(
    "hidden",
    running || progress.status === "completed" || progress.rowsCollected === 0,
  );
  partialBtn.classList.toggle(
    "hidden",
    running || progress.rowsCollected === 0,
  );

  if (progress.status === "completed") {
    showAlert(`Export complete — ${progress.rowsCollected} leads downloaded.`, "success");
  } else if (progress.status === "cancelled") {
    showAlert("Export cancelled. You can download a partial CSV.", "error");
  } else if (progress.status === "error" && progress.error) {
    showAlert(progress.error, "error");
  }
}

function updateMeetAlfredProgressUI(progress: MeetAlfredProgress | null): void {
  if (!progress || progress.status === "idle") {
    meetAlfredProgressSection.classList.add("hidden");
    return;
  }

  meetAlfredProgressSection.classList.remove("hidden");

  const totalPart =
    progress.totalResults !== null
      ? `${progress.resolvedCount + progress.skippedCount} / ${progress.totalResults}`
      : `${progress.resolvedCount + progress.skippedCount}`;

  meetAlfredProgressText.textContent = `Resolving profiles ${totalPart} · ${progress.resolvedCount} resolved · ${progress.skippedCount} skipped · page ${progress.currentPage}`;

  const pct =
    progress.totalResults && progress.totalResults > 0
      ? Math.min(
          100,
          ((progress.resolvedCount + progress.skippedCount) /
            progress.totalResults) *
            100,
        )
      : progress.estimatedPages
        ? Math.min(100, (progress.currentPage / progress.estimatedPages) * 100)
        : 10;

  meetAlfredProgressFill.style.width = `${pct}%`;

  const running = progress.status === "running";
  meetAlfredBtn.disabled = running;
  meetAlfredCancelBtn.classList.toggle("hidden", !running);
  meetAlfredResumeBtn.classList.toggle(
    "hidden",
    running || progress.status === "completed" || progress.rowsCollected === 0,
  );
  meetAlfredPartialBtn.classList.toggle(
    "hidden",
    running || progress.rowsCollected === 0,
  );

  if (progress.status === "completed") {
    showAlert(
      `Meet Alfred export complete — ${progress.resolvedCount} profiles resolved (${progress.skippedCount} skipped).`,
      "success",
    );
  } else if (progress.status === "cancelled") {
    showAlert(
      "Meet Alfred export cancelled. You can download partial CSV files.",
      "error",
    );
  } else if (progress.status === "error" && progress.error) {
    showAlert(progress.error, "error");
  }
}

function syncExportButtons(
  standard: ExportProgress | null,
  meetAlfred: MeetAlfredProgress | null,
  isPeopleSearch: boolean,
): void {
  const standardRunning = standard?.status === "running";
  const meetAlfredRunning = meetAlfred?.status === "running";
  const enabled = isPeopleSearch && !standardRunning && !meetAlfredRunning;

  exportBtn.disabled = !enabled && !standardRunning;
  meetAlfredBtn.disabled = !enabled && !meetAlfredRunning;
}

async function refreshTabStatus(): Promise<void> {
  try {
    const [tabData, meetAlfredProgress] = await Promise.all([
      sendBackground<{
        isPeopleSearch: boolean;
        totalResults: number | null;
        canResume: boolean;
        progress: ExportProgress | null;
      }>({ type: "CHECK_TAB" }),
      sendBackground<MeetAlfredProgress | null>({ type: "GET_MEET_ALFRED_STATE" }),
    ]);

    pageStatusEl.classList.remove("ok", "warn");

    if (tabData.isPeopleSearch) {
      pageStatusEl.classList.add("ok");
      const totalText =
        tabData.totalResults !== null
          ? `${tabData.totalResults.toLocaleString()} leads detected`
          : "People search detected";
      pageStatusText.textContent = totalText;
    } else {
      pageStatusEl.classList.add("warn");
      pageStatusText.textContent =
        "Open a Sales Navigator people search with visible results.";
    }

    if (tabData.canResume) {
      resumeBtn.classList.remove("hidden");
      partialBtn.classList.remove("hidden");
    }

    const canResumeMeetAlfred =
      !!meetAlfredProgress &&
      (meetAlfredProgress.status === "cancelled" ||
        meetAlfredProgress.status === "paused") &&
      meetAlfredProgress.rowsCollected > 0;

    if (canResumeMeetAlfred) {
      meetAlfredResumeBtn.classList.remove("hidden");
      meetAlfredPartialBtn.classList.remove("hidden");
    }

    updateStandardProgressUI(tabData.progress);
    updateMeetAlfredProgressUI(meetAlfredProgress);
    syncExportButtons(tabData.progress, meetAlfredProgress, tabData.isPeopleSearch);
  } catch (err) {
    pageStatusEl.classList.add("warn");
    pageStatusText.textContent =
      "Could not reach the page. Reload the Sales Navigator tab.";
    exportBtn.disabled = true;
    meetAlfredBtn.disabled = true;
    showAlert((err as Error).message);
  }
}

function startPolling(): void {
  if (pollTimer !== null) return;
  pollTimer = window.setInterval(() => {
    void refreshTabStatus();
  }, 1000);
}

function stopPolling(): void {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

exportBtn.addEventListener("click", async () => {
  hideAlert();
  try {
    exportBtn.disabled = true;
    meetAlfredBtn.disabled = true;
    const progress = await sendBackground<ExportProgress | null>({
      type: "START_EXPORT",
      settings: {
        searchLabel: searchLabelInput.value.trim(),
        maxPages: Number(maxPagesInput.value) || DEFAULT_MAX_PAGES,
        pageDelayMs: 2000,
      },
    });
    updateStandardProgressUI(progress);
    startPolling();
  } catch (err) {
    showAlert((err as Error).message);
    exportBtn.disabled = false;
    meetAlfredBtn.disabled = false;
  }
});

meetAlfredBtn.addEventListener("click", async () => {
  hideAlert();
  const confirmed = window.confirm(
    "Meet Alfred export opens each lead profile to resolve public linkedin.com/in/ URLs.\n\n~2–4 seconds per lead (~25–40 min for 553 leads).\n\nKeep the Sales Navigator tab open and in the foreground. Continue?",
  );
  if (!confirmed) return;

  try {
    exportBtn.disabled = true;
    meetAlfredBtn.disabled = true;
    const progress = await sendBackground<MeetAlfredProgress | null>({
      type: "START_MEET_ALFRED_EXPORT",
      settings: {
        searchLabel: searchLabelInput.value.trim(),
        maxPages: Number(maxPagesInput.value) || DEFAULT_MAX_PAGES,
        pageDelayMs: 3000,
      },
    });
    updateMeetAlfredProgressUI(progress);
    startPolling();
  } catch (err) {
    showAlert((err as Error).message);
    exportBtn.disabled = false;
    meetAlfredBtn.disabled = false;
  }
});

cancelBtn.addEventListener("click", async () => {
  try {
    const progress = await sendBackground<ExportProgress | null>({
      type: "CANCEL_EXPORT",
    });
    updateStandardProgressUI(progress);
  } catch (err) {
    showAlert((err as Error).message);
  }
});

meetAlfredCancelBtn.addEventListener("click", async () => {
  try {
    const progress = await sendBackground<MeetAlfredProgress | null>({
      type: "CANCEL_MEET_ALFRED_EXPORT",
    });
    updateMeetAlfredProgressUI(progress);
  } catch (err) {
    showAlert((err as Error).message);
  }
});

resumeBtn.addEventListener("click", async () => {
  hideAlert();
  try {
    const progress = await sendBackground<ExportProgress | null>({
      type: "RESUME_EXPORT",
    });
    updateStandardProgressUI(progress);
    startPolling();
  } catch (err) {
    showAlert((err as Error).message);
  }
});

meetAlfredResumeBtn.addEventListener("click", async () => {
  hideAlert();
  try {
    const progress = await sendBackground<MeetAlfredProgress | null>({
      type: "RESUME_MEET_ALFRED_EXPORT",
    });
    updateMeetAlfredProgressUI(progress);
    startPolling();
  } catch (err) {
    showAlert((err as Error).message);
  }
});

partialBtn.addEventListener("click", async () => {
  try {
    await sendBackground({ type: "DOWNLOAD_PARTIAL" });
    showAlert("Partial CSV downloaded.", "success");
  } catch (err) {
    showAlert((err as Error).message);
  }
});

meetAlfredPartialBtn.addEventListener("click", async () => {
  try {
    await sendBackground({ type: "DOWNLOAD_MEET_ALFRED_PARTIAL" });
    showAlert("Partial Meet Alfred CSV downloaded.", "success");
  } catch (err) {
    showAlert((err as Error).message);
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "PROGRESS_UPDATE") {
    updateStandardProgressUI(message.progress as ExportProgress);
  }
  if (message?.type === "MEET_ALFRED_PROGRESS") {
    updateMeetAlfredProgressUI(message.progress as MeetAlfredProgress);
  }
});

void refreshTabStatus();
startPolling();
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopPolling();
  else startPolling();
});
