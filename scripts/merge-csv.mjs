/**
 * Merge multiple Sales Navigator export CSV files and dedupe by profile_url.
 *
 * Usage:
 *   node scripts/merge-csv.mjs file1.csv file2.csv -o merged.csv
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const BOM = "\uFEFF";

function parseCsvLine(line) {
  const result = [];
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

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = parseCsvLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] ?? "";
    });
    return row;
  });
  return { headers, rows };
}

function escapeCsvValue(value) {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function rowsToCsv(headers, rows) {
  const body = rows
    .map((row) => headers.map((h) => escapeCsvValue(row[h])).join(","))
    .join("\n");
  return `${BOM}${headers.join(",")}\n${body}\n`;
}

const args = process.argv.slice(2);
const outIdx = args.indexOf("-o");
const output = outIdx >= 0 ? args[outIdx + 1] : "merged-sales-nav.csv";
const inputs = args.filter((a, i) => a !== "-o" && i !== outIdx + 1);

if (inputs.length < 1) {
  console.error("Usage: node scripts/merge-csv.mjs file1.csv [file2.csv ...] -o merged.csv");
  process.exit(1);
}

let headers = [];
const seen = new Set();
const merged = [];

for (const file of inputs) {
  const text = readFileSync(resolve(file), "utf8");
  const parsed = parseCsv(text);
  if (!headers.length) headers = parsed.headers;
  for (const row of parsed.rows) {
    const key = row.profile_url;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }
}

writeFileSync(resolve(output), rowsToCsv(headers, merged), "utf8");
console.log(`Merged ${merged.length} unique leads into ${output}`);
