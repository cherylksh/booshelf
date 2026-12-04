import type { Catalogue } from "../catalogue/types";
import type { ContextPackage, MatchedItem } from "./context-package";
import type { Recommendation } from "./recommendation";

export interface ConsultedEntry {
  itemId: string;
  callNumber: string;
  productName: string;
  status: string;
  matchKind: MatchedItem["matchKind"];
  reason: string;
  cited: boolean;
}

/**
 * Pure projection for the Consulted_Panel: one entry per Matched_Item, with
 * Call_Number, product name, Status, Match_Kind, reason and whether it was cited.
 *
 * Requirements: 7.2, 7.3
 */
export function describeConsultedPanel(
  cat: Catalogue,
  context: ContextPackage,
  recommendation: Pick<Recommendation, "citedItemIds"> | null,
): ConsultedEntry[] {
  const cited = new Set(recommendation?.citedItemIds ?? []);
  return context.matchedItems.map((m): ConsultedEntry => {
    const item = cat.items.find((i) => i.itemId === m.itemId);
    const product = item ? cat.products[item.productId] : undefined;
    return {
      itemId: m.itemId,
      callNumber: item?.callNumber ?? "",
      productName: product?.name.value ?? "",
      status: item?.status.value ?? "",
      matchKind: m.matchKind,
      reason: m.reason,
      cited: cited.has(m.itemId),
    };
  });
}
