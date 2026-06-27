import { parseLeadCard, sanitizePersonName } from "./parseLead";
import { rowsToCsv, mergeLeadRows } from "./csv";

const fixtureCard = `
<li data-x-search-result="LEAD">
  <a data-view-name="search-results-lead-name" href="https://www.linkedin.com/sales/lead/ACwAAB123,NAME,SEARCH">
    Jane Doe
  </a>
  <a href="https://www.linkedin.com/in/janedoe/">Jane Doe</a>
  <span data-view-name="search-results-lead-title">VP of Sales</span>
  <a data-view-name="search-results-lead-company-name" href="https://www.linkedin.com/sales/company/12345">Acme Corp</a>
  <span data-view-name="search-results-lead-location">Austin, Texas, United States</span>
  <span>2nd</span>
  <span>Shared education</span>
</li>
`;

const activityStatusCard = `
<li data-x-search-result="LEAD">
  <a data-view-name="search-results-lead-name" href="https://www.linkedin.com/sales/lead/ACwAAB456,NAME,SEARCH" aria-label="Jane Doe is reachable">
    Jane Doe is reachable
  </a>
  <span data-view-name="search-results-lead-title">VP of Sales</span>
  <a data-view-name="search-results-lead-company-name" href="https://www.linkedin.com/sales/company/12345">Acme Corp</a>
  <span data-view-name="search-results-lead-location">Austin, Texas, United States</span>
  <span>2nd</span>
</li>
`;

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function runTests(): void {
  assert(
    sanitizePersonName("William Ormerod is reachable") === "William Ormerod",
    "sanitize should strip is reachable",
  );
  assert(
    sanitizePersonName("Sanjay H. was last active 13 hours ago") === "Sanjay H.",
    "sanitize should strip was last active",
  );

  const container = document.createElement("div");
  container.innerHTML = fixtureCard;
  const card = container.querySelector("li")!;

  const row = parseLeadCard(
    card,
    "https://www.linkedin.com/sales/search/people?recentSearchId=123",
    "123",
    1,
  );

  assert(row !== null, "parseLeadCard should return a row");
  assert(row!.full_name === "Jane Doe", "name should match");
  assert(row!.headline === "VP of Sales", "headline should match");
  assert(row!.company === "Acme Corp", "company should match");
  assert(row!.company_url.includes("/sales/company/12345"), "company url should match");
  assert(row!.location.includes("Austin"), "location should match");
  assert(row!.connection_degree === "2nd", "connection degree should match");
  assert(row!.education === "", "shared education badge should not populate education");
  assert(
    row!.profile_url.includes("/sales/lead/ACwAAB123"),
    "profile url should normalize sales lead",
  );
  assert(
    row!.public_profile_url.includes("/in/janedoe"),
    "public profile url should extract /in/ link",
  );
  assert(
    row!.search_id === "123",
    "search_id should be preserved",
  );
  assert(
    row!.search_url.includes("recentSearchId=123"),
    "search url should be preserved",
  );

  const activityContainer = document.createElement("div");
  activityContainer.innerHTML = activityStatusCard;
  const activityCard = activityContainer.querySelector("li")!;
  const activityRow = parseLeadCard(
    activityCard,
    "https://www.linkedin.com/sales/search/people?recentSearchId=123",
    "123",
    1,
  );
  assert(activityRow !== null, "activity card should parse");
  assert(
    activityRow!.full_name === "Jane Doe",
    "activity status should be stripped from name",
  );

  const row2 = { ...row!, profile_url: row!.profile_url };
  const merged = mergeLeadRows([row!], [row2]);
  assert(merged.length === 1, "merge should dedupe by profile_url");

  const csv = rowsToCsv([row!]);
  assert(csv.includes("Jane Doe"), "csv should include name");
  assert(csv.includes("public_profile_url"), "csv should include public_profile_url column");
  assert(csv.startsWith("\uFEFF"), "csv should include BOM");

  console.log("All parseLead tests passed.");
}

if (typeof document !== "undefined") {
  runTests();
}

export { runTests };
