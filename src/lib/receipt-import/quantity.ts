import type { ExtractionInput, Status } from "../catalogue/types";
import type { Proposal } from "./proposal";

/** Requirement 7.5: quantities over this value need a separate confirmation step. */
export const QUANTITY_CONFIRM_THRESHOLD = 50;

type ItemFieldName = NonNullable<ExtractionInput["inferredFields"]>[number];

/**
 * One filing input per unit. Extends catalogue-core's ExtractionInput with
 * `confirmedFields`: the fields the user edited during review, which must be
 * stored as `confirmed` rather than `extracted`/`inferred` (Requirement 5.7).
 */
export type ProposalFilingInput = ExtractionInput & {
  confirmedFields?: ItemFieldName[];
};

/** Quantity validation: a finite integer >= 1 (Requirement 7.4). */
export function isValidQuantity(quantity: unknown): boolean {
  return typeof quantity === "number" && Number.isInteger(quantity) && quantity >= 1;
}

/**
 * Build one input per unit for a Proposal with Quantity N. All N inputs carry
 * identical product fields and are distinct objects. Throws RangeError when the
 * quantity is not a positive integer; the >50 confirmation is the caller's job.
 *
 * Requirements: 5.7, 6.4, 6.5, 7.1, 7.2, 7.3, 7.4, 7.5
 */
export function expandProposalToInputs(proposal: Proposal, status: Status): ProposalFilingInput[] {
  const quantity = proposal.quantity.value;
  if (!isValidQuantity(quantity)) {
    throw new RangeError(`Invalid quantity: ${String(quantity)}`);
  }

  const inferredFields: ItemFieldName[] = [];
  const confirmedFields: ItemFieldName[] = [];
  const track = (name: ItemFieldName, provenance: Proposal["name"]["provenance"]) => {
    if (provenance === "inferred") inferredFields.push(name);
    else if (provenance === "confirmed") confirmedFields.push(name);
  };

  track("name", proposal.name.provenance);
  track("category", proposal.category.provenance);
  track("ownerLabel", proposal.ownerLabel.provenance);

  const location = proposal.location?.value.trim() ?? "";
  const hasLocation = proposal.location !== undefined && location !== "";
  if (hasLocation) track("location", proposal.location!.provenance);

  const build = (): ProposalFilingInput => {
    const input: ProposalFilingInput = {
      name: proposal.name.value,
      category: proposal.category.value,
      ownerLabel: proposal.ownerLabel.value,
      status,
    };
    if (hasLocation) input.location = location;
    if (inferredFields.length > 0) input.inferredFields = [...inferredFields];
    if (confirmedFields.length > 0) input.confirmedFields = [...confirmedFields];
    return input;
  };

  return Array.from({ length: quantity }, build);
}
