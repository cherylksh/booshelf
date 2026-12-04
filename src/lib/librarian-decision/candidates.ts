import type { Catalogue, ItemUnit, Status } from "../catalogue/types";
import { getCandidateItems } from "../catalogue/rules";
import { filterItems } from "../catalogue/search";
import type { MatchedFact } from "./context-package";

export const MAX_CANDIDATES = 200;

/**
 * Wire type sent to the server for one Candidate_Set item. The server has no
 * Catalogue, so this carries everything the Librarian, the Advisor and the
 * citation enforcement need (Requirements 2.6, 3.2).
 */
export interface CandidateFact {
  itemId: string;
  callNumber: string;
  status: Status;
  /** Care_Link URLs stored on the item's Product. */
  careLinks: string[];
  /** Decision-relevant Facts, each with provenance and the Source_ID it came from. */
  facts: MatchedFact[];
}

/**
 * Pure relevance ranking: items matching the Need by product name, category
 * or keyword (via filterItems) first, then the rest, each in catalogue order.
 * Ranking only reorders; it never drops an item. Requirements 2.3, 2.5.
 */
export function rankByRelevance(
  items: ItemUnit[],
  products: Catalogue["products"],
  need: string,
): ItemUnit[] {
  const text = need.trim().toLowerCase();
  const words = text.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
  const matched = new Set<string>();
  for (const query of text === "" ? [] : [text, ...words]) {
    for (const i of filterItems(items, products, query)) matched.add(i.itemId);
  }
  const first = items.filter((i) => matched.has(i.itemId));
  const rest = items.filter((i) => !matched.has(i.itemId));
  return [...first, ...rest];
}

/**
 * Candidate_Set for a Need: catalogue-core's non-"gone" items, ordered by
 * relevance and capped at MAX_CANDIDATES. No vector search is used.
 * Requirements: 2.1, 2.2, 2.3, 2.5, 2.7
 */
export function buildCandidateSet(cat: Catalogue, need: string): ItemUnit[] {
  const nonGone = getCandidateItems(cat);
  return rankByRelevance(nonGone, cat.products, need).slice(0, MAX_CANDIDATES);
}

/**
 * Projects each item of the given Candidate_Set into its wire form. Iterates
 * only over `candidates`, never over `cat.items`, so nothing outside the
 * Candidate_Set is sent. Requirements: 2.6, 3.2
 */
export function buildCandidateFacts(cat: Catalogue, candidates: ItemUnit[]): CandidateFact[] {
  return candidates.map((item): CandidateFact => {
    const product = Object.prototype.hasOwnProperty.call(cat.products, item.productId)
      ? cat.products[item.productId]
      : undefined;
    const sourceId = item.sourceIds[0];
    const facts: MatchedFact[] = [];
    const add = (field: string, fact: { value: unknown; provenance: MatchedFact["provenance"] } | undefined) => {
      if (fact) facts.push({ field, value: fact.value, provenance: fact.provenance, sourceId });
    };

    add("name", product?.name);
    add("category", product?.category);
    add("keywords", product?.keywords);
    add("ownerLabel", item.ownerLabel);
    add("status", item.status);
    add("condition", item.condition);
    add("location", item.location);

    return {
      itemId: item.itemId,
      callNumber: item.callNumber,
      status: item.status.value,
      careLinks: (product?.careLinks ?? []).map((c) => c.value),
      facts,
    };
  });
}
