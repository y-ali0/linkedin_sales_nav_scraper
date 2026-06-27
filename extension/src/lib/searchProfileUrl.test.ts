import {
  buildLinkedInPeopleSearchUrl,
  extractSerpCandidatesFromHrefs,
  isLinkedInLoginPage,
  normalizeLinkedInProfileUrl,
  pickBestProfileUrl,
} from "./searchProfileUrl";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

export function runSearchProfileUrlTests(): void {
  const withCompany = buildLinkedInPeopleSearchUrl("Jane Doe", "Acme Corp");
  assert(
    withCompany ===
      "https://www.linkedin.com/search/results/people/?keywords=Jane%20Doe%20Acme%20Corp",
    "linkedin search url with company",
  );

  const nameOnly = buildLinkedInPeopleSearchUrl("Jane Doe", "");
  assert(
    nameOnly ===
      "https://www.linkedin.com/search/results/people/?keywords=Jane%20Doe",
    "linkedin search url name only",
  );

  assert(
    normalizeLinkedInProfileUrl(
      "https://www.linkedin.com/in/janedoe/",
    ) === "https://www.linkedin.com/in/janedoe/",
    "direct linkedin url",
  );
  assert(
    normalizeLinkedInProfileUrl("https://www.linkedin.com/in/feed/") === null,
    "reject feed slug",
  );

  const candidates = extractSerpCandidatesFromHrefs([
    {
      href: "https://www.linkedin.com/in/janedoe/",
      context: "Jane Doe - VP Sales - Acme Corp",
    },
    {
      href: "https://www.linkedin.com/in/otherperson/",
      context: "Other Person - Engineer at Other Co",
    },
  ]);
  assert(candidates.length === 2, "two unique candidates");
  assert(
    pickBestProfileUrl(candidates, "Jane Doe", "Acme Corp") ===
      "https://www.linkedin.com/in/janedoe/",
    "prefer company and name match",
  );
  assert(
    pickBestProfileUrl(candidates, "Jane Doe", "") ===
      "https://www.linkedin.com/in/janedoe/",
    "prefer name match when no company",
  );

  assert(
    isLinkedInLoginPage(
      "https://www.linkedin.com/login",
      "Sign in to LinkedIn",
    ),
    "detect login url",
  );
  assert(
    !isLinkedInLoginPage(
      "https://www.linkedin.com/search/results/people/",
      "Jane Doe VP Sales",
    ),
    "normal search page",
  );

  console.log("All searchProfileUrl tests passed.");
}

if (typeof process !== "undefined") {
  runSearchProfileUrlTests();
}
