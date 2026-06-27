import {
  extractPublicProfileUrlFromRoot,
  isValidPanelRoot,
  panelContainsLead,
  slugFromSalesLeadHref,
} from "./publicProfileUrl";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

export function runPublicProfileUrlTests(): void {
  const fromSlug = slugFromSalesLeadHref(
    "https://www.linkedin.com/sales/lead/ACwAAB123,janedoe,SEARCH",
  );
  assert(fromSlug === "https://www.linkedin.com/in/janedoe/", "slug from sales lead");

  const noSlug = slugFromSalesLeadHref(
    "https://www.linkedin.com/sales/lead/ACwAAB123,ACwAAC456,SEARCH",
  );
  assert(noSlug === null, "reject non-vanity segment");

  if (typeof document !== "undefined") {
    const searchWrapper = document.createElement("div");
    searchWrapper.id = "search-results-container";
    searchWrapper.innerHTML = `<li data-x-search-result="LEAD">Other</li>`;
    assert(!isValidPanelRoot(searchWrapper), "reject search results container");

    const leadPanel = document.createElement("div");
    leadPanel.className = "lead-sidesheet";
    leadPanel.innerHTML = `
      <a href="https://www.linkedin.com/sales/lead/ACwAABBp9KMB5bqvXkZPu7qwfxZ-XkmGlK296h4">William Ormerod</a>
      <span>VP at Example Co</span>
    `;
    assert(
      panelContainsLead(
        leadPanel,
        "ACwAABBp9KMB5bqvXkZPu7qwfxZ-XkmGlK296h4",
        "William Ormerod",
      ),
      "panel contains lead by id and name",
    );

    const stalePanel = document.createElement("div");
    stalePanel.className = "lead-sidesheet";
    stalePanel.innerHTML = `
      <a href="https://www.linkedin.com/in/priya-patel-11009697/">Priya Patel</a>
    `;
    assert(
      !panelContainsLead(
        stalePanel,
        "ACwAABBp9KMB5bqvXkZPu7qwfxZ-XkmGlK296h4",
        "William Ormerod",
      ),
      "reject stale panel for different lead",
    );

    const suffixPanel = document.createElement("div");
    suffixPanel.className = "lead-sidesheet";
    suffixPanel.innerHTML = `
      <a href="https://www.linkedin.com/sales/lead/ACwAAB123,NAME,SEARCH">Patrick Ottersbach</a>
    `;
    assert(
      panelContainsLead(suffixPanel, "", "Patrick Ottersbach, CFA"),
      "match name without credential suffix",
    );

    const panel = document.createElement("div");
    panel.innerHTML = `
      <a href="https://www.linkedin.com/sales/lead/ACwAAB123,william-ormerod,SEARCH">William</a>
      <a href="https://www.linkedin.com/in/william-ormerod/">View profile</a>
    `;

    const url = extractPublicProfileUrlFromRoot(panel);
    assert(url.includes("/in/william-ormerod"), "extract /in/ from panel root");

    const slugOnly = document.createElement("div");
    slugOnly.innerHTML = `
      <a href="https://www.linkedin.com/sales/lead/ACwAAB123,janedoe,SEARCH">Jane</a>
    `;
    const slugUrl = extractPublicProfileUrlFromRoot(slugOnly);
    assert(slugUrl === "https://www.linkedin.com/in/janedoe/", "fallback slug in panel");
  }

  console.log("All publicProfileUrl tests passed.");
}

runPublicProfileUrlTests();
