import {
  leadToMeetAlfredRow,
  meetAlfredRowsToCsv,
  splitFullName,
} from "./meetAlfredCsv";
import type { LeadRow } from "./types";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

export function runMeetAlfredTests(): void {
  const names = splitFullName("Jane Marie Doe");
  assert(names.first_name === "Jane", "first name");
  assert(names.last_name === "Marie Doe", "last name");

  const single = splitFullName("Madonna");
  assert(single.first_name === "Madonna", "single name first");
  assert(single.last_name === "", "single name last");

  const lead: LeadRow = {
    full_name: "Jane Doe",
    headline: "VP Sales",
    company: "Acme",
    company_url: "",
    location: "",
    profile_url: "https://www.linkedin.com/sales/lead/ACwAAA",
    public_profile_url: "",
    connection_degree: "",
    education: "",
    search_id: "123",
    search_url: "https://www.linkedin.com/sales/search/people?recentSearchId=123",
    page_number: 1,
    scraped_at: new Date().toISOString(),
  };

  const row = leadToMeetAlfredRow(
    lead,
    "https://www.linkedin.com/in/janedoe/",
  );
  assert(
    row.linkedin_profile_url === "https://www.linkedin.com/in/janedoe/",
    "linkedin_profile_url",
  );
  assert(row.first_name === "Jane", "row first name");
  assert(row.last_name === "Doe", "row last name");
  assert(row.company === "Acme", "company");
  assert(row.title === "VP Sales", "title");

  const csv = meetAlfredRowsToCsv([row]);
  const lines = csv.trim().split("\n");
  assert(lines[0].startsWith("linkedin_profile_url"), "header");
  assert(lines[1].includes("linkedin.com/in/janedoe"), "csv row");

  console.log("All meetAlfred tests passed.");
}

if (typeof process !== "undefined") {
  runMeetAlfredTests();
}
