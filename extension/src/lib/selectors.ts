/**
 * Centralized DOM selectors for Sales Navigator people search.
 * LinkedIn rotates CSS classes; prefer data-* attributes and structural patterns.
 */
export const SELECTORS = {
  searchResultsContainer: [
    "#search-results-container",
    '[data-sn-view-name="search-results"]',
    "main",
  ],
  leadCards: [
    '[data-x-search-result="LEAD"]',
    '[data-view-name="search-results-lead-result"]',
    "#search-results-container ol > li",
    '#search-results-container [role="listitem"]',
    '#search-results-container li.artdeco-list__item',
    '[data-sn-view-name="search-results"] ol > li',
  ],
  leadName: [
    '[data-view-name="search-results-lead-name"]',
    'a[data-view-name="search-results-lead-name"]',
    '[data-anonymize="person-name"]',
    'a[href*="/sales/lead/"]',
    'a[href*="/in/"]',
  ],
  leadCompany: [
    '[data-view-name="search-results-lead-company-name"]',
    'a[data-view-name="search-results-lead-company-name"]',
    '[data-anonymize="company-name"]',
    '[data-view-name*="company-name"]',
    'a[href*="/sales/company/"]',
    'a[href*="/company/"]',
  ],
  leadTitle: [
    '[data-view-name="search-results-lead-title"]',
    '[data-anonymize="title"]',
  ],
  leadLocation: [
    '[data-view-name="search-results-lead-location"]',
    '[data-anonymize="location"]',
  ],
  pagination: [
    '[data-sn-view-name="search-pagination"]',
    ".artdeco-pagination",
    'nav[aria-label*="pagination" i]',
  ],
  nextButton: [
    'button[aria-label="Next"]',
    'button[aria-label="Next page"]',
    ".artdeco-pagination__button--next",
    'button.artdeco-pagination__button--next',
  ],
  resultCount: [
    '[data-x--search-results-count]',
    ".search-results__total",
    "h2.t-16",
    "h2",
  ],
} as const;

export function queryFirst(
  root: ParentNode,
  selectors: readonly string[],
): Element | null {
  for (const selector of selectors) {
    const el = root.querySelector(selector);
    if (el) return el;
  }
  return null;
}

export function queryAll(
  root: ParentNode,
  selectors: readonly string[],
): Element[] {
  let best: Element[] = [];
  for (const selector of selectors) {
    const els = Array.from(root.querySelectorAll(selector));
    if (els.length > best.length) best = els;
  }
  return dedupeNestedElements(best);
}

/** Keep outermost elements when selectors match nested nodes. */
export function dedupeNestedElements(elements: Element[]): Element[] {
  return elements.filter(
    (el) => !elements.some((other) => other !== el && other.contains(el)),
  );
}

