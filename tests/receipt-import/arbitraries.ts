/**
 * fast-check arbitraries for receipt-import property tests.
 *
 * Catalogue-level generators (`arbCatalogue`, `arbOwnerLabel`, ...) are re-exported
 * from the catalogue-core test arbitraries rather than redefined.
 *
 * Requirements: 3.3 (proposal per extracted line), 7.4, 7.5 (quantity validation)
 */
import fc from "fast-check";
import {
  type ExtractedLine,
  type ExtractionFailureReason,
  type ExtractionResponse,
  type Proposal,
  type ProposalField,
} from "../../src/lib/receipt-import/proposal";
import { arbCatalogue, arbCategory, arbIsoTimestamp, arbOwnerLabel, arbText } from "../catalogue/arbitraries";

export { arbCatalogue, arbCategory, arbIsoTimestamp, arbOwnerLabel, arbText };

/** Maximum receipt length accepted by the Add_Receipts_Screen (Requirement 1.4). */
export const MAX_RECEIPT_LENGTH = 20_000;

// ---------------------------------------------------------------------------
// Receipt text
// ---------------------------------------------------------------------------

const arbReceiptLine: fc.Arbitrary<string> = fc.oneof(
  arbText,
  fc.tuple(arbText, fc.integer({ min: 1, max: 99 }), fc.integer({ min: 0, max: 9999 })).map(
    ([name, qty, cents]) => `${qty} x ${name}  ${(cents / 100).toFixed(2)}`,
  ),
);

/**
 * Non-blank receipt text of 1..20,000 characters: a few lines with mixed case,
 * and occasional extra spaces / tabs / blank lines so normalization is exercised.
 */
export const arbReceiptText: fc.Arbitrary<string> = fc
  .tuple(
    fc.array(
      fc.tuple(fc.constantFrom("", "  ", "\t"), arbReceiptLine, fc.constantFrom("\n", "\r\n", "\n\n", "   \n")),
      { minLength: 1, maxLength: 15 },
    ),
    arbText,
  )
  .map(([rows, anchor]) => {
    // `anchor` guarantees at least one non-whitespace character.
    const text = rows.map(([pad, line, eol]) => `${pad}${line}${eol}`).join("") + anchor;
    return text.slice(0, MAX_RECEIPT_LENGTH);
  })
  .filter((t) => t.trim().length > 0);

/** Empty or whitespace-only text (Requirement 1.3). */
export const arbWhitespaceOnlyText: fc.Arbitrary<string> = fc.oneof(
  fc.constant(""),
  fc.array(fc.constantFrom(" ", "\t", "\n", "\r", "\u00a0", "\u2003"), { maxLength: 200 }).map((cs) => cs.join("")),
);

// ---------------------------------------------------------------------------
// Quantity
// ---------------------------------------------------------------------------

/**
 * Any quantity a user or extractor might produce, biased toward the boundaries
 * that Requirements 7.4 and 7.5 care about: 0, negatives, fractions, 1, 50, 51+.
 * May be invalid (not a positive integer) or over the confirmation threshold.
 */
export const arbQuantity: fc.Arbitrary<number> = fc.oneof(
  { weight: 2, arbitrary: fc.constant(0) },
  { weight: 2, arbitrary: fc.integer({ min: -1000, max: -1 }) },
  { weight: 2, arbitrary: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }).filter((n) => !Number.isInteger(n)) },
  { weight: 2, arbitrary: fc.constant(1) },
  { weight: 2, arbitrary: fc.constant(50) },
  { weight: 2, arbitrary: fc.constant(51) },
  { weight: 2, arbitrary: fc.integer({ min: 51, max: 10_000 }) },
  { weight: 3, arbitrary: fc.integer({ min: 2, max: 49 }) },
);

/** A positive integer 1..50: fileable without extra confirmation. */
export const arbValidQuantity: fc.Arbitrary<number> = fc.oneof(
  { weight: 2, arbitrary: fc.constant(1) },
  { weight: 1, arbitrary: fc.constant(50) },
  { weight: 4, arbitrary: fc.integer({ min: 1, max: 50 }) },
);

// ---------------------------------------------------------------------------
// Extraction output
// ---------------------------------------------------------------------------

const LINE_FIELDS = ["name", "category", "quantity", "price", "purchaseDate", "store"] as const;

const arbIsoDate: fc.Arbitrary<string> = arbIsoTimestamp.map((t) => t.slice(0, 10));

/** One schema-valid extracted line. Optional fields are sometimes absent. */
export const arbExtractedLine: fc.Arbitrary<ExtractedLine> = fc.record(
  {
    name: arbText,
    category: arbCategory,
    quantity: arbValidQuantity,
    price: fc.integer({ min: 0, max: 1_000_000 }).map((c) => c / 100),
    purchaseDate: arbIsoDate,
    store: arbText,
    uncertainFields: fc.uniqueArray(fc.constantFrom(...LINE_FIELDS), { maxLength: LINE_FIELDS.length }),
    inferredFields: fc.uniqueArray(fc.constantFrom(...LINE_FIELDS), { maxLength: LINE_FIELDS.length }),
  },
  { requiredKeys: ["name", "category"] },
);

/** A schema-valid Extraction_Service response with 0..8 lines. */
export const arbExtractionResponse: fc.Arbitrary<ExtractionResponse> = fc
  .array(arbExtractedLine, { maxLength: 8 })
  .map((lines) => ({ lines }));

// ---------------------------------------------------------------------------
// Proposal
// ---------------------------------------------------------------------------

function arbProposalField<T>(value: fc.Arbitrary<T>): fc.Arbitrary<ProposalField<T>> {
  return fc.record({
    value,
    provenance: fc.constantFrom<ProposalField<T>["provenance"]>("extracted", "inferred", "confirmed"),
    uncertain: fc.boolean(),
  });
}

export interface ProposalOptions {
  /** Quantity values to generate. Defaults to `arbValidQuantity` (1..50). */
  quantity?: fc.Arbitrary<number>;
}

/**
 * A reviewable Proposal. Quantity defaults to a valid 1..50 value; pass
 * `{ quantity: arbQuantity }` to include invalid and oversized quantities.
 * `decision` is left unset (not yet reviewed).
 */
export function arbProposal(options: ProposalOptions = {}): fc.Arbitrary<Proposal> {
  return fc
    .record(
      {
        proposalId: fc.uuid(),
        sourceId: fc.uuid(),
        name: arbProposalField(arbText),
        category: arbProposalField(arbCategory),
        quantity: arbProposalField(options.quantity ?? arbValidQuantity),
        price: arbProposalField(fc.integer({ min: 0, max: 1_000_000 }).map((c) => c / 100)),
        purchaseDate: arbProposalField(arbIsoDate),
        store: arbProposalField(arbText),
        ownerLabel: arbProposalField(arbOwnerLabel),
        location: arbProposalField(fc.oneof(arbText, fc.constant(""), fc.constant("   "))),
      },
      { requiredKeys: ["proposalId", "sourceId", "name", "category", "quantity", "ownerLabel"] },
    )
    .map((p) => p as Proposal);
}

// ---------------------------------------------------------------------------
// Category names (call-number prefix tests)
// ---------------------------------------------------------------------------

const SHARED_PREFIX_NAMES = ["Kitchen", "Kite", "Kit", "Kitchenware", "Kitten", "Garden", "Gardening", "Gar", "Tools", "Toys", "Tot"];
const ACCENTED_NAMES = ["Café", "Cafe", "Cafè", "Crème", "Creme", "Élan", "Elan", "Ünder"];
const NO_LETTER_NAMES = ["123", "---", "42 7", "#1", "2024"];
const SHORT_NAMES = ["TV", "Tv", "T V", "A", "Ab"];

/** Spread of case and internal-whitespace variants of a base name. */
function arbVariant(base: string): fc.Arbitrary<string> {
  return fc.constantFrom(
    base,
    base.toUpperCase(),
    base.toLowerCase(),
    base.replace(/(.)/, " $1"),
    base.replace(/(.)(.)/, "$1 $2"),
    ` ${base}  `,
  );
}

/**
 * Non-blank category names chosen to stress prefix allocation: names sharing their
 * first three letters, case and whitespace variants of the same category, accented
 * names, names with no letters, and short names.
 */
export const arbCategoryName: fc.Arbitrary<string> = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(...SHARED_PREFIX_NAMES).chain(arbVariant) },
  { weight: 2, arbitrary: fc.constantFrom(...ACCENTED_NAMES).chain(arbVariant) },
  { weight: 2, arbitrary: fc.constantFrom(...NO_LETTER_NAMES) },
  { weight: 1, arbitrary: fc.constantFrom(...SHORT_NAMES) },
  { weight: 2, arbitrary: arbCategory },
  { weight: 2, arbitrary: fc.stringMatching(/^[A-Za-z]{3}[A-Za-z0-9 ]{0,6}$/).filter((s) => s.trim().length > 0) },
);

// ---------------------------------------------------------------------------
// Failure reasons
// ---------------------------------------------------------------------------

export const FAILURE_REASONS: readonly ExtractionFailureReason[] = [
  "network",
  "timeout",
  "quota",
  "schema-mismatch",
  "no-products",
];

export const arbFailureReason: fc.Arbitrary<ExtractionFailureReason> = fc.constantFrom(...FAILURE_REASONS);
