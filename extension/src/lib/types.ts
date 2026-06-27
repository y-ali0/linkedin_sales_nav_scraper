import type { MeetAlfredRow, SkippedLeadRow } from "./meetAlfredCsv";

export interface LeadRow {
  full_name: string;
  headline: string;
  company: string;
  company_url: string;
  location: string;
  profile_url: string;
  public_profile_url: string;
  connection_degree: string;
  education: string;
  search_id: string;
  search_url: string;
  page_number: number;
  scraped_at: string;
}

export interface ScrapePageResult {
  rows: LeadRow[];
  hasNextPage: boolean;
  currentPage: number;
  totalResults: number | null;
  pageFingerprint: string;
  isPeopleSearch: boolean;
}

export interface ExportSettings {
  searchLabel: string;
  maxPages: number;
  pageDelayMs: number;
}

export type ExportStatus =
  | "idle"
  | "running"
  | "paused"
  | "completed"
  | "cancelled"
  | "error";

export interface ExportProgress {
  status: ExportStatus;
  currentPage: number;
  estimatedPages: number | null;
  rowsCollected: number;
  totalResults: number | null;
  searchUrl: string;
  error?: string;
}

export interface ExportJobState {
  status: ExportStatus;
  tabId: number;
  searchUrl: string;
  searchLabel: string;
  maxPages: number;
  pageDelayMs: number;
  rows: LeadRow[];
  seenProfileUrls: string[];
  currentPage: number;
  totalResults: number | null;
  lastPageFingerprint: string;
  startedAt: string;
  updatedAt: string;
  error?: string;
}

export const CSV_COLUMNS: (keyof LeadRow)[] = [
  "full_name",
  "headline",
  "company",
  "company_url",
  "location",
  "profile_url",
  "public_profile_url",
  "connection_degree",
  "education",
  "search_id",
  "search_url",
  "page_number",
  "scraped_at",
];

export const DEFAULT_MAX_PAGES = 30;
export const DEFAULT_PAGE_DELAY_MS = 2000;
export const MEET_ALFRED_LEAD_DELAY_MS = 2500;
export const MEET_ALFRED_PAGE_DELAY_MS = 3000;
export const STORAGE_KEY = "exportJobState";
export const MEET_ALFRED_STORAGE_KEY = "meetAlfredJobState";

export interface MeetAlfredProgress {
  status: ExportStatus;
  currentPage: number;
  estimatedPages: number | null;
  rowsCollected: number;
  resolvedCount: number;
  skippedCount: number;
  totalResults: number | null;
  searchUrl: string;
  error?: string;
}

export interface MeetAlfredJobState {
  status: ExportStatus;
  tabId: number;
  searchUrl: string;
  searchLabel: string;
  maxPages: number;
  pageDelayMs: number;
  leadDelayMs: number;
  meetAlfredRows: MeetAlfredRow[];
  skippedRows: SkippedLeadRow[];
  seenProfileUrls: string[];
  currentPage: number;
  totalResults: number | null;
  lastPageFingerprint: string;
  pendingLeads: LeadRow[];
  pendingResolveIndex: number;
  startedAt: string;
  updatedAt: string;
  error?: string;
}

export type ContentMessage =
  | { type: "SCRAPE_PAGE"; searchUrl: string }
  | { type: "GO_TO_NEXT_PAGE" }
  | { type: "GET_PAGE_INFO" }
  | { type: "RESOLVE_PUBLIC_URL"; profileUrl: string; fullName: string };

export type BackgroundMessage =
  | { type: "START_EXPORT"; settings: ExportSettings }
  | { type: "CANCEL_EXPORT" }
  | { type: "RESUME_EXPORT" }
  | { type: "DOWNLOAD_PARTIAL" }
  | { type: "GET_STATE" }
  | { type: "CHECK_TAB" }
  | { type: "START_MEET_ALFRED_EXPORT"; settings: ExportSettings }
  | { type: "CANCEL_MEET_ALFRED_EXPORT" }
  | { type: "RESUME_MEET_ALFRED_EXPORT" }
  | { type: "DOWNLOAD_MEET_ALFRED_PARTIAL" }
  | { type: "GET_MEET_ALFRED_STATE" };

export type MessageResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };
