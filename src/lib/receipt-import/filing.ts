import type { CatalogueStore } from "../catalogue/store";
import { OwnerLabelSchema } from "../catalogue/types";
import type { Proposal } from "./proposal";
import { expandProposalToInputs, isValidQuantity, QUANTITY_CONFIRM_THRESHOLD } from "./quantity";

export type FilingDecision = "accept" | "reject" | "not-keeping";

export interface FilingOptions {
  /** Explicit confirmation for a Quantity over QUANTITY_CONFIRM_THRESHOLD (Requirement 7.5). */
  confirmLargeQuantity?: boolean;
}

export type FilingBlockReason = "invalid-owner-label" | "invalid-quantity" | "confirmation-required";

export type FilingResult =
  /** Units were filed; `callNumbers` lists each created call number once (Requirement 11.6). */
  | { status: "filed"; callNumbers: string[] }
  /** The Proposal was rejected; the catalogue is unchanged. */
  | { status: "rejected"; callNumbers: [] }
  /** Filing was blocked before any write; the Proposal stays available. */
  | { status: "blocked"; reason: FilingBlockReason; callNumbers: [] }
  /**
   * A store write failed. The Proposal stays available. `callNumbers` lists
   * units already created before the failure (empty when the first write failed).
   */
  | { status: "failed"; error: unknown; callNumbers: string[] };

/**
 * File one reviewed Proposal through the exported CatalogueStore operations.
 * `accept` files `owned`; `not-keeping` files `gone`; `reject` writes nothing.
 * The first unit goes through `addItemFromExtraction`; the remaining N-1 reuse
 * its productId through `addSiblingUnit`, all linked to the Proposal's source.
 *
 * Requirements: 5.3-5.8, 6.1, 6.5, 7.1, 7.2, 7.4, 7.5, 11.1-11.3, 11.5, 11.6
 */
export async function fileProposal(
  store: Pick<CatalogueStore, "addItemFromExtraction" | "addSiblingUnit">,
  proposal: Proposal,
  decision: FilingDecision,
  options: FilingOptions = {},
): Promise<FilingResult> {
  if (decision === "reject") return { status: "rejected", callNumbers: [] };

  if (!OwnerLabelSchema.safeParse(proposal.ownerLabel.value).success) {
    return { status: "blocked", reason: "invalid-owner-label", callNumbers: [] };
  }
  const quantity = proposal.quantity.value;
  if (!isValidQuantity(quantity)) {
    return { status: "blocked", reason: "invalid-quantity", callNumbers: [] };
  }
  if (quantity > QUANTITY_CONFIRM_THRESHOLD && options.confirmLargeQuantity !== true) {
    return { status: "blocked", reason: "confirmation-required", callNumbers: [] };
  }

  const inputs = expandProposalToInputs(proposal, decision === "accept" ? "owned" : "gone");
  const callNumbers: string[] = [];

  try {
    const first = await store.addItemFromExtraction(inputs[0], proposal.sourceId);
    callNumbers.push(first.callNumber);
    for (const input of inputs.slice(1)) {
      const unit = await store.addSiblingUnit(first.productId, input, proposal.sourceId);
      callNumbers.push(unit.callNumber);
    }
  } catch (error) {
    return { status: "failed", error, callNumbers };
  }

  return { status: "filed", callNumbers };
}

export interface ManualEntryInput {
  name: string;
  category: string;
  /** Defaults to 1. */
  quantity?: number;
  /** Defaults to "personal". */
  ownerLabel?: "personal" | "shared";
  location?: string;
  /** Defaults to "accept" (owned). */
  decision?: Exclude<FilingDecision, "reject">;
}

export type ManualEntryResult =
  | { status: "invalid"; errors: { name?: string; category?: string }; callNumbers: [] }
  | FilingResult;

/**
 * Validate a hand-entered item, build a Proposal with every field `confirmed`,
 * and file it through `fileProposal`.
 *
 * Requirements: 10.2, 10.3, 10.4
 */
export async function fileManualEntry(
  store: Pick<CatalogueStore, "addItemFromExtraction" | "addSiblingUnit">,
  input: ManualEntryInput,
  sourceId: string,
  options: FilingOptions = {},
): Promise<ManualEntryResult> {
  const errors: { name?: string; category?: string } = {};
  if (typeof input.name !== "string" || input.name.trim() === "") {
    errors.name = "Product name is required.";
  }
  if (typeof input.category !== "string" || input.category.trim() === "") {
    errors.category = "Category is required.";
  }
  if (errors.name !== undefined || errors.category !== undefined) {
    return { status: "invalid", errors, callNumbers: [] };
  }

  const confirmed = <T>(value: T) => ({ value, provenance: "confirmed" as const, uncertain: false });
  const proposal: Proposal = {
    proposalId: `${sourceId}:manual`,
    sourceId,
    name: confirmed(input.name.trim()),
    category: confirmed(input.category.trim()),
    quantity: confirmed(input.quantity ?? 1),
    ownerLabel: confirmed(input.ownerLabel ?? "personal"),
  };
  if (input.location !== undefined) proposal.location = confirmed(input.location);

  return fileProposal(store, proposal, input.decision ?? "accept", options);
}
