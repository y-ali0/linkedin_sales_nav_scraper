# Sales Navigator Search Export

Chrome extension that exports your **LinkedIn Sales Navigator people search** results to a CSV file while you are logged in. Built for lists of hundreds of leads (e.g. 553) with automatic pagination, progress tracking, resume, and partial download.

## What this tool does

This extension reads lead cards visible on your Sales Navigator people search page, walks through each page of results, and downloads a CSV you can open in Excel or Google Sheets and share with teammates.

## Prerequisites

- Google Chrome (desktop)
- Active **LinkedIn Sales Navigator** subscription
- A saved **people search** URL (not company search), e.g. `https://www.linkedin.com/sales/search/people?...`
- **Node.js 18+** (only for one-time install/build)

## One-time setup (install the extension)

| Step | Action |
|------|--------|
| 1 | Download or clone this repo to your computer |
| 2 | Open Terminal and `cd` into the project folder |
| 3 | Run `cd extension && npm install` |
| 4 | Run `npm run build` |
| 5 | Open Chrome → **Extensions** (`chrome://extensions`) |
| 6 | Enable **Developer mode** (top-right toggle) |
| 7 | Click **Load unpacked** |
| 8 | Select the `extension/dist` folder inside this project |
| 9 | Pin the extension icon to your toolbar (puzzle piece → pin) |

## Before each export

- Log into LinkedIn in Chrome (same browser profile where the extension is installed)
- Open Sales Navigator and navigate to your **people search** results
- Confirm the result list is visible (lead cards on screen, not a login or empty page)
- Note the total count shown by Sales Nav (e.g. **553**) — you will compare this to the CSV row count

## Run an export (step by step)

| Step | Action |
|------|--------|
| 1 | Stay on the Sales Navigator **people search** tab |
| 2 | Click the extension icon in your toolbar |
| 3 | *(Optional)* Enter a **search label** (e.g. `enterprise-q2`) — used in the filename |
| 4 | *(Optional)* Adjust **max pages** if your list is larger than ~750 leads (default **30** is enough for 553 leads / ~23 pages) |
| 5 | Click **Export CSV** |
| 6 | Watch progress, e.g. `Page 8 / ~23 · 192 / 553 leads` |
| 7 | **Keep the tab open and in the foreground** until the export finishes (~1–2 min for 553 leads) |
| 8 | When complete, Chrome downloads a file like `sales-nav-enterprise-q2-2026-06-22-1430.csv` |
| 9 | Open the CSV in Excel or Google Sheets and confirm row count ≈ total shown in Sales Nav |

## What's in the CSV

| Column | Description |
|--------|-------------|
| `full_name` | Lead name |
| `headline` | Job title / headline |
| `company` | Current company |
| `company_url` | Company page link (when shown on card) |
| `location` | Location |
| `profile_url` | Sales Navigator lead link (`/sales/lead/...`) |
| `public_profile_url` | Public LinkedIn profile (`/in/...`) when shown on card |
| `connection_degree` | 1st / 2nd / 3rd+ if shown |
| `education` | School name only when shown on card (often blank; excludes "Shared education" badges) |
| `search_id` | Compact saved-search ID (e.g. `5673471730`) extracted from LinkedIn's search state |
| `search_url` | Compact people search URL (`?recentSearchId=...`) — small enough to share in spreadsheets |
| `page_number` | Which page the row came from |
| `scraped_at` | When the row was captured |

## Export for Meet Alfred (friends without Sales Navigator)

[Meet Alfred](https://help.meetalfred.com/en/articles/3461257-how-to-create-campaigns-using-csv-uploads) CSV import requires **public LinkedIn profile URLs** in **Column A** (`https://www.linkedin.com/in/...`). Sales Navigator `/sales/lead/...` links from the normal export **will not work** for someone who does not have Sales Nav.

Use the separate **Export for Meet Alfred** button in the popup:

| Step | Action |
|------|--------|
| 1 | Open your Sales Navigator people search |
| 2 | Click the extension → **Export for Meet Alfred** |
| 3 | Confirm the time warning (~2–5 sec per lead; panel misses add ~4–6 sec for Google lookup) |
| 4 | Keep the Sales Navigator tab **open and in the foreground** until finished |
| 5 | Chrome downloads `meetalfred-{label}-{date}.csv` ready for Meet Alfred import |
| 6 | If any leads could not be resolved, a `meetalfred-skipped-{date}.csv` is also downloaded |

### Meet Alfred CSV columns

| Column | Content |
|--------|---------|
| `linkedin_profile_url` | Public profile URL (`https://www.linkedin.com/in/...`) — **required by Meet Alfred** |
| `first_name` | Parsed from full name |
| `last_name` | Parsed from full name |
| `company` | Company from search card |
| `title` | Headline / job title |

Skipped leads CSV also includes `resolve_source` (`panel`, `linkedin`, or `skipped`) to show which stage failed.

### How public URLs are resolved

1. **Panel scrape (primary):** Opens each lead's **side panel** on the search page only — it never navigates to a full `/sales/lead/` profile page.
2. **LinkedIn search fallback:** For panel misses only, opens a **hidden LinkedIn tab** (your Sales Nav tab stays put) and searches people by name + company on `linkedin.com/search/results/people`, then picks the best matching `/in/` link from the results.

**Fallback caveats:** Uses your logged-in LinkedIn session. Very common names without a distinctive company may resolve to the wrong person — review skipped vs resolved rows on a small test export first. LinkedIn may rate-limit rapid searches on very large exports.

### Time estimates

| Leads | Approximate time |
|-------|------------------|
| 20 | ~1–3 minutes |
| 553 | ~30–50 minutes |

The extension opens each lead's side panel to scrape the public `/in/` URL, then tries LinkedIn people search in a background tab for panel misses. It throttles between leads to reduce rate-limit risk. You can **Cancel** and **Download partial Meet Alfred CSV** mid-run, or **Resume** later in the same browser session.

**Rate-limit caution:** Run during normal work hours, keep the Sales Nav tab open, and do not run multiple exports in parallel. Automated profile visits may violate LinkedIn's Terms of Service — use for personal/internal purposes only.

Docs: [Meet Alfred CSV uploads](https://help.meetalfred.com/en/articles/3461257-how-to-create-campaigns-using-csv-uploads) · [LinkedIn campaigns in Meet Alfred](https://help.meetalfred.com/en/articles/8122286-how-to-create-automated-linkedin-campaigns-in-meet-alfred)

## Running a second or larger search later

1. Open the new saved search in Sales Navigator
2. Click the extension → optionally set a new search label
3. Export again — you get a separate CSV with a different filename
4. Use the `search_url` column to tell exports apart

### Merge multiple CSV files

To combine exports and remove duplicates by profile URL:

```bash
node scripts/merge-csv.mjs export-a.csv export-b.csv -o merged.csv
```

## If something goes wrong

| Problem | What to do |
|---------|------------|
| Extension says you are not on a people search page | Navigate to a Sales Navigator **people** search with visible results, then reopen the popup |
| Export stopped mid-way | Reopen popup → click **Resume export**, or **Download partial CSV** to save rows collected so far |
| Row count lower than Sales Nav total | Re-run export; check max pages setting; ensure tab stayed open |
| Empty columns (especially education) | Expected — only actual school names are exported, not LinkedIn badges |
| `public_profile_url` blank on normal export | Expected on list cards — use **Export for Meet Alfred** for public `/in/` URLs |
| Meet Alfred import rejects URLs | Ensure you used **Export for Meet Alfred**, not the normal CSV |
| Meet Alfred export skips most leads (`No public /in/ URL in panel`) | Rebuild/reload extension after updates. Keep tab focused. If skips persist, open DevTools on the Sales Nav tab, run `localStorage.setItem('salesNavExportDebugResolve','1')`, retry 3 leads, and check console for `[SalesNavExport:resolve]` logs |
| All leads skipped with `Lead panel did not open` | Reload extension after rebuild — this usually means panel selectors were too strict. Latest builds restore sidesheet selectors and validate panel content per lead |
| `meetalfred-skipped-*.csv` has many rows | Review `reason`, `resolve_source`, and diagnostic columns. `resolve_source=linkedin` means panel scrape missed and LinkedIn people search also failed |
| Meet Alfred export is slower on some leads | Full-profile fallback navigates to the lead page and back (~5–10s per hard lead). Expected for profiles without `/in/` in the side panel |
| Extension missing after Chrome restart | Re-enable in `chrome://extensions` if needed |
| LinkedIn shows a verification or error | Complete it manually, wait a few minutes, try again with the tab focused |

## Sharing the CSV with others

- Send the `.csv` file directly (email, Drive, Slack, etc.)
- Recipients do **not** need the extension — only the CSV file
- Data is from your Sales Navigator search; use in line with LinkedIn's terms

## Sharing the extension with teammates

- Each person needs their own Sales Navigator login
- Each person repeats **One-time setup** on their machine
- Alternatively: publish to Chrome Web Store (unlisted) later for easier distribution

## Rebuilding after code updates

```bash
cd extension
npm run build
```

Then go to `chrome://extensions` → click the **reload** icon on this extension.

## Development

```bash
cd extension
npm run dev    # watch mode with CRXJS
npm run build  # production build to extension/dist
```

## Legal note

This tool reads data you can already see in your Sales Navigator subscription. Automated collection may violate LinkedIn's Terms of Service. Use for personal/internal purposes only, export at a reasonable pace, and do not redistribute data in prohibited ways.
