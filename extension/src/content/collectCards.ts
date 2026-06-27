import { findProfileLink, fingerprintCards, normalizeProfileUrl } from "../lib/parseLead";
import { dedupeNestedElements, queryAll, SELECTORS } from "../lib/selectors";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getResultsContainer(): ParentNode {
  return (
    document.querySelector("#search-results-container") ??
    document.querySelector('[data-sn-view-name="search-results"]') ??
    document
  );
}

function getCardsFromSelectors(container: ParentNode): Element[] {
  return queryAll(container, SELECTORS.leadCards);
}

function getCardsFromLeadAnchors(container: ParentNode): Element[] {
  const anchors = Array.from(
    container.querySelectorAll(
      'a[href*="/sales/lead/"], a[href*="/sales/people/"], a[href*="/in/"]',
    ),
  ) as HTMLAnchorElement[];

  const cards = new Map<string, Element>();

  for (const anchor of anchors) {
    const text = anchor.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const aria = anchor.getAttribute("aria-label")?.trim() ?? "";
    const label = text || aria;

    if (!label || label.length > 100) continue;
    if (/mutual connection|profile photo|view profile/i.test(label)) continue;

    const card =
      anchor.closest('[data-x-search-result="LEAD"]') ??
      anchor.closest('[role="listitem"]') ??
      anchor.closest("li.artdeco-list__item") ??
      anchor.closest("li");

    if (!card) continue;

    const key = normalizeProfileUrl(anchor.href);
    if (!cards.has(key)) cards.set(key, card);
  }

  return Array.from(cards.values());
}

function mergeCardSets(...sets: Element[][]): Element[] {
  const byKey = new Map<string, Element>();

  for (const set of sets) {
    for (const card of set) {
      const link = findProfileLink(card);
      const key = link
        ? normalizeProfileUrl(link.href)
        : `text:${card.textContent?.slice(0, 80) ?? ""}`;
      if (!byKey.has(key)) byKey.set(key, card);
    }
  }

  return Array.from(byKey.values());
}

function findScrollableContainer(): HTMLElement | null {
  const candidates = [
    "#search-results-container",
    '[data-sn-view-name="search-results"]',
    "#search-results-container ol",
    ".search-results__result-list",
  ];

  for (const selector of candidates) {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement && el.scrollHeight > el.clientHeight + 40) {
      return el;
    }
  }

  const sample = document.querySelector('[data-x-search-result="LEAD"], #search-results-container li');
  let node = sample?.parentElement ?? null;
  while (node) {
    if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + 40) {
      return node;
    }
    node = node.parentElement;
  }

  return null;
}

function collectVisibleCards(container: ParentNode): Element[] {
  const fromSelectors = getCardsFromSelectors(container);
  const fromAnchors = getCardsFromLeadAnchors(container);
  return dedupeNestedElements(mergeCardSets(fromSelectors, fromAnchors));
}

/**
 * Scroll through the results list to force virtualized cards into the DOM,
 * then return the union of all unique lead cards found.
 */
export async function collectAllLeadCards(): Promise<Element[]> {
  const container = getResultsContainer();
  const scrollable = findScrollableContainer();
  const collected = new Map<string, Element>();

  const addCards = (cards: Element[]) => {
    for (const card of cards) {
      const link = findProfileLink(card);
      const key = link
        ? normalizeProfileUrl(link.href)
        : `text:${card.textContent?.slice(0, 80) ?? ""}`;
      if (!collected.has(key)) collected.set(key, card);
    }
  };

  addCards(collectVisibleCards(container));

  if (scrollable) {
    const step = Math.max(250, Math.floor(scrollable.clientHeight * 0.7));
    let lastSize = collected.size;
    let stablePasses = 0;

    scrollable.scrollTop = 0;
    await sleep(200);

    for (let i = 0; i < 40; i++) {
      scrollable.scrollTop = Math.min(
        scrollable.scrollTop + step,
        scrollable.scrollHeight,
      );
      await sleep(300);
      addCards(collectVisibleCards(container));

      if (collected.size === lastSize) {
        stablePasses++;
        if (stablePasses >= 3) break;
      } else {
        stablePasses = 0;
        lastSize = collected.size;
      }

      if (scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 4) {
        await sleep(400);
        addCards(collectVisibleCards(container));
        if (collected.size === lastSize) {
          stablePasses++;
          if (stablePasses >= 2) break;
        }
        lastSize = collected.size;
      }
    }

    scrollable.scrollTop = 0;
    await sleep(150);
  }

  return Array.from(collected.values());
}

export function getLeadCardsSnapshot(): Element[] {
  return collectVisibleCards(getResultsContainer());
}

export function fingerprintFromCards(cards: Element[]): string {
  return fingerprintCards(cards);
}
