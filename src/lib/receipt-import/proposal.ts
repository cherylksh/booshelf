import { z } from "zod";

/** What the Extraction_Service must return for one receipt line. */
export const ExtractedLineSchema = z.object({
  name: z.string().min(1),
  category: z.string().min(1),
  quantity: z.number().int().positive().optional(), // absent => Proposal quantity 1
  price: z.number().nonnegative().optional(),
  purchaseDate: z.string().optional(), // ISO date, best-effort
  store: z.string().optional(),
  uncertainFields: z.array(z.string()).optional(), // Librarian-flagged uncertainty
  inferredFields: z.array(z.string()).optional(), // derived, not read directly
});
export type ExtractedLine = z.infer<typeof ExtractedLineSchema>;

/** The Extraction_Service response: zero or more lines. */
export const ExtractionResponseSchema = z.object({
  lines: z.array(ExtractedLineSchema),
});
export type ExtractionResponse = z.infer<typeof ExtractionResponseSchema>;

/** One Proposal field, using the same Provenance vocabulary as catalogue-core. */
export interface ProposalField<T> {
  value: T;
  provenance: "extracted" | "inferred" | "confirmed";
  uncertain: boolean;
}

/** An in-browser, unsaved, reviewable draft of one receipt line. Never persisted directly. */
export interface Proposal {
  proposalId: string; // local id, not an Item_ID
  sourceId: string; // the already-saved Receipt_Source
  name: ProposalField<string>;
  category: ProposalField<string>;
  quantity: ProposalField<number>;
  price?: ProposalField<number>;
  purchaseDate?: ProposalField<string>;
  store?: ProposalField<string>;
  ownerLabel: ProposalField<"personal" | "shared">;
  location?: ProposalField<string>;
  decision?: "accept" | "reject" | "not-keeping";
}

export type ExtractionFailureReason =
  | "network"
  | "timeout"
  | "quota"
  | "schema-mismatch"
  | "no-products";

/**
 * Pure: turns raw Extraction_Service JSON into Proposals or a failure reason.
 * - one Proposal per line, in order
 * - fields read directly are `extracted`; fields named in `inferredFields` are `inferred`
 * - absent quantity defaults to 1 (provenance `inferred`, since it was not read from the receipt)
 * - ownerLabel defaults to `personal` (provenance `inferred`, until the user chooses)
 * - proposalId is deterministic: `${sourceId}:${index}`
 */
export function proposalsFromExtractionResponse(
  raw: unknown,
  sourceId: string,
): { proposals: Proposal[] } | { failure: ExtractionFailureReason } {
  const parsed = ExtractionResponseSchema.safeParse(raw);
  if (!parsed.success) return { failure: "schema-mismatch" };
  if (parsed.data.lines.length === 0) return { failure: "no-products" };

  const proposals = parsed.data.lines.map((line, index): Proposal => {
    const inferred = new Set(line.inferredFields ?? []);
    const uncertain = new Set(line.uncertainFields ?? []);
    const field = <T>(key: string, value: T): ProposalField<T> => ({
      value,
      provenance: inferred.has(key) ? "inferred" : "extracted",
      uncertain: uncertain.has(key),
    });

    const proposal: Proposal = {
      proposalId: `${sourceId}:${index}`,
      sourceId,
      name: field("name", line.name),
      category: field("category", line.category),
      quantity:
        line.quantity === undefined
          ? { value: 1, provenance: "inferred", uncertain: uncertain.has("quantity") }
          : field("quantity", line.quantity),
      ownerLabel: { value: "personal", provenance: "inferred", uncertain: false },
    };
    if (line.price !== undefined) proposal.price = field("price", line.price);
    if (line.purchaseDate !== undefined) {
      proposal.purchaseDate = field("purchaseDate", line.purchaseDate);
    }
    if (line.store !== undefined) proposal.store = field("store", line.store);
    return proposal;
  });

  return { proposals };
}
