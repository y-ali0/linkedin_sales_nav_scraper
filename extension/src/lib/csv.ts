import { CSV_COLUMNS, type LeadRow } from "./types";

function escapeCsvValue(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function rowsToCsv(rows: LeadRow[]): string {
  const header = CSV_COLUMNS.join(",");
  const body = rows
    .map((row) =>
      CSV_COLUMNS.map((col) => escapeCsvValue(String(row[col] ?? ""))).join(","),
    )
    .join("\n");
  return `\uFEFF${header}\n${body}\n`;
}

export function csvToDataUrl(csv: string): string {
  return `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
}

export function buildFilename(searchLabel: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const slug = searchLabel
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug
    ? `sales-nav-${slug}-${stamp}.csv`
    : `sales-nav-export-${stamp}.csv`;
}

export function mergeLeadRows(
  existing: LeadRow[],
  incoming: LeadRow[],
): LeadRow[] {
  const seen = new Set(existing.map((r) => r.profile_url));
  const merged = [...existing];
  for (const row of incoming) {
    if (!row.profile_url || seen.has(row.profile_url)) continue;
    seen.add(row.profile_url);
    merged.push(row);
  }
  return merged;
}

export function parseCsv(text: string): LeadRow[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]);
  const rows: LeadRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const partial: Partial<LeadRow> = {};
    headers.forEach((h, idx) => {
      if ((CSV_COLUMNS as string[]).includes(h)) {
        (partial as Record<string, string>)[h] = values[idx] ?? "";
      }
    });
    if (partial.profile_url) rows.push(partial as LeadRow);
  }
  return rows;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

export function mergeCsvFiles(csvTexts: string[]): LeadRow[] {
  let merged: LeadRow[] = [];
  for (const text of csvTexts) {
    merged = mergeLeadRows(merged, parseCsv(text));
  }
  return merged;
}
