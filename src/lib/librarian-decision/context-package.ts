import { z } from "zod";
import { ProvenanceSchema } from "../catalogue/types";

export const MatchKindSchema = z.enum(["exact", "alternative"]);
export type MatchKind = z.infer<typeof MatchKindSchema>;

export const LookupStatusSchema = z.enum(["matches-found", "no-suitable-match", "lookup-failed"]);
export type LookupStatus = z.infer<typeof LookupStatusSchema>;

/** One decision-relevant Fact as handed to the Advisor, carrying its own provenance and source. */
export const MatchedFactSchema = z.object({
  field: z.string().min(1),
  value: z.unknown(),
  provenance: ProvenanceSchema,
  sourceId: z.string().min(1),
});
export type MatchedFact = z.infer<typeof MatchedFactSchema>;

export const MatchedItemSchema = z.object({
  itemId: z.string().min(1),
  matchKind: MatchKindSchema,
  reason: z.string().min(1),
  facts: z.array(MatchedFactSchema),
});
export type MatchedItem = z.infer<typeof MatchedItemSchema>;

export const CareOptionSchema = z.object({
  itemId: z.string().min(1),
  careLink: z.string().min(1),
});
export type CareOption = z.infer<typeof CareOptionSchema>;

export const UnknownSchema = z.object({
  description: z.string().min(1),
  suggestedQuestion: z.string().min(1),
});
export type Unknown = z.infer<typeof UnknownSchema>;

export const ContextPackageSchema = z.object({
  matchedItems: z.array(MatchedItemSchema),
  careOptions: z.array(CareOptionSchema),
  unknowns: z.array(UnknownSchema),
  lookupStatus: LookupStatusSchema,
});
export type ContextPackage = z.infer<typeof ContextPackageSchema>;

export type ContextPackageFailure = { failure: "schema-mismatch" };

/** Pure: drops top-level keys whose value is null (models send null for "unused"). */
export function stripNullKeys(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return raw;
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null));
}

/** Pure: validates raw Librarian JSON. No I/O. */
export function validateContextPackage(raw: unknown): ContextPackage | ContextPackageFailure {
  const parsed = ContextPackageSchema.safeParse(stripNullKeys(raw));
  return parsed.success ? parsed.data : { failure: "schema-mismatch" };
}

/** Pure: classifies the Lookup_Status from a validated Librarian result (Requirement 4). */
export function classifyLookupStatus(matchedItems: MatchedItem[]): LookupStatus {
  return matchedItems.length > 0 ? "matches-found" : "no-suitable-match";
}
