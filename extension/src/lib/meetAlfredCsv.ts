import type { LeadRow } from "./types";

export interface MeetAlfredRow {
  linkedin_profile_url: string;
  first_name: string;
  last_name: string;
  company: string;
  title: string;
}

export interface SkippedLeadRow {
  profile_url: string;
  full_name: string;
  reason: string;
  resolve_source: string;
  matched_selector: string;
  in_link_count: string;
  panel_found_ms: string;
  click_retries: string;
  used_card_shortcut: string;
  href_sample_1: string;
}

export interface ResolveDiagnosticsInput {
  matchedSelector?: string;
  inLinkCount?: number;
  panelFoundMs?: number;
  clickRetries?: number;
  usedCardShortcut?: boolean;
  hrefSamples?: string[];
}

export const MEET_ALFRED_COLUMNS: (keyof MeetAlfredRow)[] = [
  "linkedin_profile_url",
  "first_name",
  "last_name",
  "company",
  "title",
];

export const SKIPPED_COLUMNS: (keyof SkippedLeadRow)[] = [
  "profile_url",
  "full_name",
  "reason",
  "resolve_source",
  "matched_selector",
  "in_link_count",
  "panel_found_ms",
  "click_retries",
  "used_card_shortcut",
  "href_sample_1",
];

export function splitFullName(fullName: string): {
  first_name: string;
  last_name: string;
} {
  const trimmed = fullName.trim();
  if (!trimmed) return { first_name: "", last_name: "" };

  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) {
    return { first_name: parts[0], last_name: "" };
  }

  return {
    first_name: parts[0],
    last_name: parts.slice(1).join(" "),
  };
}

export function leadToMeetAlfredRow(
  lead: LeadRow,
  publicUrl: string,
): MeetAlfredRow {
  const { first_name, last_name } = splitFullName(lead.full_name);
  return {
    linkedin_profile_url: publicUrl,
    first_name,
    last_name,
    company: lead.company,
    title: lead.headline,
  };
}

export function skippedLeadRow(
  lead: LeadRow,
  reason: string,
  diagnostics?: ResolveDiagnosticsInput,
  resolveSource: "panel" | "linkedin" | "skipped" = "skipped",
): SkippedLeadRow {
  const hrefSample =
    diagnostics?.hrefSamples?.find((h) => h.includes("/in/")) ??
    diagnostics?.hrefSamples?.[0] ??
    "";

  return {
    profile_url: lead.profile_url,
    full_name: lead.full_name,
    reason,
    resolve_source: resolveSource,
    matched_selector: diagnostics?.matchedSelector ?? "",
    in_link_count: String(diagnostics?.inLinkCount ?? ""),
    panel_found_ms: String(diagnostics?.panelFoundMs ?? ""),
    click_retries: String(diagnostics?.clickRetries ?? ""),
    used_card_shortcut: diagnostics?.usedCardShortcut ? "yes" : "no",
    href_sample_1: hrefSample,
  };
}

function escapeCsvValue(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function rowsToCsvGeneric<T extends object>(
  columns: (keyof T & string)[],
  rows: T[],
): string {
  const header = columns.join(",");
  const body = rows
    .map((row) =>
      columns
        .map((col) => escapeCsvValue(String((row as Record<string, string>)[col] ?? "")))
        .join(","),
    )
    .join("\n");
  return `\uFEFF${header}\n${body}\n`;
}

export function meetAlfredRowsToCsv(rows: MeetAlfredRow[]): string {
  return rowsToCsvGeneric(MEET_ALFRED_COLUMNS, rows);
}

export function skippedRowsToCsv(rows: SkippedLeadRow[]): string {
  return rowsToCsvGeneric(SKIPPED_COLUMNS, rows);
}

export function buildMeetAlfredFilename(searchLabel: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const slug = searchLabel
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug
    ? `meetalfred-${slug}-${stamp}.csv`
    : `meetalfred-export-${stamp}.csv`;
}

export function buildSkippedFilename(searchLabel: string): string {
  const base = buildMeetAlfredFilename(searchLabel).replace(
    /^meetalfred/,
    "meetalfred-skipped",
  );
  return base;
}
