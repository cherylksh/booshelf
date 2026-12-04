import type { Source } from "../catalogue/types";
import type { Proposal, ProposalField } from "./proposal";

/** Fields the review screen shows (Requirement 4.1), in display order. */
export const REVIEW_FIELDS = [
  "name",
  "category",
  "quantity",
  "price",
  "purchaseDate",
  "store",
] as const;

/** Every Proposal field a user can edit. */
export const EDITABLE_FIELDS = [
  ...REVIEW_FIELDS,
  "ownerLabel",
  "location",
] as const;

export type ProposalFieldName = (typeof EDITABLE_FIELDS)[number];

/** Visible text of the uncertainty marker; never colour alone (Requirement 4.4). */
export const UNCERTAINTY_MARKER_TEXT = "Uncertain: please check";

export interface FieldView {
  field: ProposalFieldName;
  /** Display value; empty string when the field is missing. */
  value: string | number;
  /** Provenance label; null when the field is missing. */
  provenance: ProposalField<unknown>["provenance"] | null;
  /** Text-bearing marker, or null when the field is certain. */
  uncertaintyMarker: string | null;
  /** True when the field is missing and the user must type a value. */
  missing: boolean;
}

export interface ProposalView {
  proposalId: string;
  fields: FieldView[];
  /** The originating Source's stored text (Requirement 4.2). */
  sourceText: string;
}

function describeField(
  field: ProposalFieldName,
  entry: ProposalField<string | number> | undefined,
  missingIsUncertain: boolean,
): FieldView | null {
  if (entry === undefined) {
    if (!missingIsUncertain) return null;
    return {
      field,
      value: "",
      provenance: null,
      uncertaintyMarker: UNCERTAINTY_MARKER_TEXT,
      missing: true,
    };
  }
  const flagged = entry.uncertain || entry.provenance === "inferred";
  return {
    field,
    value: entry.value,
    provenance: entry.provenance,
    uncertaintyMarker: flagged ? UNCERTAINTY_MARKER_TEXT : null,
    missing: false,
  };
}

/**
 * Pure: projects a Proposal and its Source into what the review card shows.
 * - every present field carries its value and Provenance label
 * - a field that is uncertain or `inferred` gets a text uncertainty marker
 * - a missing receipt field (price, date, store) is empty and marked uncertain
 * - ownerLabel is always shown; location is shown only when present, since it is optional
 */
export function describeProposal(proposal: Proposal, source: Source): ProposalView {
  const candidates: Array<[ProposalFieldName, ProposalField<string | number> | undefined, boolean]> = [
    ["name", proposal.name, true],
    ["category", proposal.category, true],
    ["quantity", proposal.quantity, true],
    ["price", proposal.price, true],
    ["purchaseDate", proposal.purchaseDate, true],
    ["store", proposal.store, true],
    ["ownerLabel", proposal.ownerLabel, true],
    ["location", proposal.location, false],
  ];
  const fields: FieldView[] = [];
  for (const [field, entry, missingIsUncertain] of candidates) {
    const view = describeField(field, entry, missingIsUncertain);
    if (view) fields.push(view);
  }
  return {
    proposalId: proposal.proposalId,
    fields,
    sourceText: source.text ?? "",
  };
}

/**
 * Pure: replaces one field's value and sets its Provenance to `confirmed`.
 * The edited field is no longer uncertain. All other fields are unchanged.
 * Returns a new Proposal; the input is not mutated.
 */
export function applyProposalEdit(
  proposal: Proposal,
  field: ProposalFieldName,
  value: string | number,
): Proposal {
  const confirmed = <T>(v: T): ProposalField<T> => ({
    value: v,
    provenance: "confirmed",
    uncertain: false,
  });
  switch (field) {
    case "name":
    case "category":
    case "purchaseDate":
    case "store":
    case "location":
      return { ...proposal, [field]: confirmed(String(value)) };
    case "quantity":
    case "price":
      return { ...proposal, [field]: confirmed(Number(value)) };
    case "ownerLabel":
      return {
        ...proposal,
        ownerLabel: confirmed(value === "shared" ? "shared" : "personal"),
      };
  }
}
