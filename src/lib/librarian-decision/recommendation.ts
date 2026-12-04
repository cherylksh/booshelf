import { z } from "zod";
import type { Catalogue, Status } from "../catalogue/types";
import type { CandidateFact } from "./candidates";
import { stripNullKeys, type ContextPackage } from "./context-package";

export const OutcomeSchema = z.enum(["use-existing", "care-repair", "buy", "check-first"]);
export type Outcome = z.infer<typeof OutcomeSchema>;

export const ProposedUpdateSchema = z.object({
  itemId: z.string().min(1),
  field: z.string().min(1),
  currentValue: z.unknown(),
  proposedValue: z.unknown(),
});
export type ProposedUpdate = z.infer<typeof ProposedUpdateSchema>;

export const ClarifyingQuestionSchema = z.string().min(1);

export const RecommendationSchema = z
  .object({
    outcome: OutcomeSchema,
    explanation: z.string().min(1),
    citedItemIds: z.array(z.string().min(1)),
    careOptions: z.array(z.object({ itemId: z.string().min(1), careLink: z.string().min(1) })).optional(),
    clarifyingQuestion: ClarifyingQuestionSchema.optional(),
    proposedUpdate: ProposedUpdateSchema.optional(),
  })
  .superRefine((r, ctx) => {
    if ((r.outcome === "use-existing" || r.outcome === "care-repair") && r.citedItemIds.length === 0) {
      ctx.addIssue({ code: "custom", message: `${r.outcome} requires at least one cited item` });
    }
    if (r.outcome === "check-first" && !r.clarifyingQuestion) {
      ctx.addIssue({ code: "custom", message: "check-first requires a clarifying question" });
    }
  });
export type Recommendation = z.infer<typeof RecommendationSchema>;

export type RecommendationFailure = { failure: "schema-mismatch" | "no-valid-citation" };

/** Pure: validates raw Advisor JSON against the Recommendation schema. No I/O. */
export function parseRecommendation(raw: unknown): Recommendation | { failure: "schema-mismatch" } {
  const parsed = RecommendationSchema.safeParse(stripNullKeys(raw));
  return parsed.success ? parsed.data : { failure: "schema-mismatch" };
}

/**
 * The facts enforcement needs about each item. Built from the request's
 * candidateFacts on the server (no Catalogue there) and from the live
 * Catalogue in the browser.
 */
export interface CitationSource {
  items: { itemId: string; status: Status; careLinks: string[] }[];
}

/** Server side: the only source available is what the request carried. */
export function sourceFromCandidateFacts(candidateFacts: CandidateFact[]): CitationSource {
  return {
    items: candidateFacts.map((c) => ({ itemId: c.itemId, status: c.status, careLinks: c.careLinks })),
  };
}

/** Browser side: the live Catalogue, which may differ from what was sent. */
export function sourceFromCatalogue(cat: Catalogue): CitationSource {
  return {
    items: cat.items.map((i) => {
      const product = Object.prototype.hasOwnProperty.call(cat.products, i.productId)
        ? cat.products[i.productId]
        : undefined;
      return {
        itemId: i.itemId,
        status: i.status.value,
        careLinks: (product?.careLinks ?? []).map((c) => c.value),
      };
    }),
  };
}

/**
 * Drops any cited id that is not in `source`, has status "gone", or is not a
 * Matched_Item of `context`. Returns a Decision_Failure when an outcome that
 * needs a citation has none left, or a `use-existing` Recommendation has no
 * remaining citation with status "owned" or "lent-out".
 *
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.7, 6.8, 6.9
 */
export function enforceCitations(
  source: CitationSource,
  context: ContextPackage,
  recommendation: Recommendation,
): Recommendation | { failure: "no-valid-citation" } {
  const byId = new Map(source.items.map((i) => [i.itemId, i]));
  const matchedIds = new Set(context.matchedItems.map((m) => m.itemId));

  const valid: CitationSource["items"] = [];
  const seen = new Set<string>();
  for (const id of recommendation.citedItemIds) {
    if (seen.has(id)) continue;
    const item = byId.get(id);
    if (!item || item.status === "gone" || !matchedIds.has(id)) continue;
    seen.add(id);
    valid.push(item);
  }

  const needsCitation = recommendation.outcome === "use-existing" || recommendation.outcome === "care-repair";
  if (needsCitation && valid.length === 0) return { failure: "no-valid-citation" };

  if (recommendation.outcome === "use-existing") {
    if (!valid.some((i) => i.status === "owned" || i.status === "lent-out")) {
      return { failure: "no-valid-citation" };
    }
  }

  return { ...recommendation, citedItemIds: valid.map((i) => i.itemId) };
}

/**
 * Keeps only Care_Options whose careLink is stored on a cited item in
 * `source`. Zero remaining options is valid (rendered as "General advice"),
 * so this never fails by itself.
 *
 * Requirements: 3.6, 8.1, 8.3, 8.4, 8.6
 */
export function enforceCareOptions(source: CitationSource, recommendation: Recommendation): Recommendation {
  const byId = new Map(source.items.map((i) => [i.itemId, i]));
  const careOptions = (recommendation.careOptions ?? []).filter((option) => {
    const item = byId.get(option.itemId);
    return (
      !!item &&
      recommendation.citedItemIds.includes(option.itemId) &&
      item.careLinks.includes(option.careLink)
    );
  });
  return { ...recommendation, careOptions };
}
