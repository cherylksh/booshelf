import { CatalogueValidationError, type Catalogue } from "./types";

const CATEGORY_CODE_RE = /^[A-Z]{3}$/;
const MAX_SEQUENCE = 9999;

/** Fallback code used when a category name has no usable letters. */
export const DEFAULT_CATEGORY_CODE = "GEN";

/**
 * Generate a new Item_ID (UUID v4). Uses the Web Crypto API, which is
 * available in browsers (secure contexts) and Node 19+.
 */
export function generateItemId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }
  if (c && typeof c.getRandomValues === "function") {
    const b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; // version 4
    b[8] = (b[8] & 0x3f) | 0x80; // variant 10xx
    const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  throw new Error("No secure random source available to generate an Item_ID");
}

/**
 * Derive a 3-letter uppercase category code from a category name,
 * e.g. "Kitchen" -> "KIT", "Power tools" -> "POW", "TV" -> "TVX".
 * Accents are stripped; names with no letters yield DEFAULT_CATEGORY_CODE.
 */
export function categoryCodeFromName(name: string): string {
  const letters = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
  if (letters.length === 0) return DEFAULT_CATEGORY_CODE;
  return letters.slice(0, 3).padEnd(3, "X");
}

function normalizeCategory(name: string): string {
  return name.replace(/\s+/g, "").toLowerCase();
}

function nameLetters(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
}

/**
 * Resolve the call-number prefix for a category.
 *
 * 1. A category that already has an Item_Unit keeps the prefix stored on its
 *    call number (never recomputed).
 * 2. Otherwise the derived code is used if no other category uses it.
 * 3. Otherwise candidates are tried in a fixed order: first + second + each
 *    later letter; first + each ordered pair of the remaining letters; then
 *    AAA..ZZZ. The first unused code wins.
 * 4. If every code is taken, throws CatalogueValidationError.
 */
export function resolveCategoryCode(catalogue: Catalogue, category: string): string {
  const wanted = normalizeCategory(category);
  const used = new Set<string>();
  let existing: string | undefined;
  for (const item of catalogue.items) {
    const prefix = item.callNumber.split("-")[0];
    used.add(prefix);
    if (existing === undefined) {
      const product = catalogue.products[item.productId];
      if (product && normalizeCategory(product.category.value) === wanted) existing = prefix;
    }
  }
  if (existing !== undefined) return existing;

  const base = categoryCodeFromName(category);
  if (!used.has(base)) return base;

  const letters = nameLetters(category).padEnd(3, "X");
  const candidates: string[] = [];
  for (let i = 2; i < letters.length; i++) candidates.push(letters[0] + letters[1] + letters[i]);
  for (let i = 1; i < letters.length; i++) {
    for (let j = i + 1; j < letters.length; j++) candidates.push(letters[0] + letters[i] + letters[j]);
  }
  for (const c of candidates) if (!used.has(c)) return c;

  const A = 65;
  for (let a = 0; a < 26; a++) {
    for (let b = 0; b < 26; b++) {
      for (let c = 0; c < 26; c++) {
        const code = String.fromCharCode(A + a, A + b, A + c);
        if (!used.has(code)) return code;
      }
    }
  }
  throw new CatalogueValidationError(`No category codes remain for category "${category}"`);
}

/**
 * Produce the next Call_Number `{CODE}-{NNNN}` for a category code, never
 * colliding with any call number already in the catalogue.
 *
 * Uses one more than the highest existing sequence for the code; if that
 * would exceed 9999, falls back to the lowest unused sequence. Throws
 * CatalogueValidationError if the code is malformed or all 9999 numbers
 * for the code are taken.
 */
export function nextCallNumber(categoryCode: string, catalogue: Catalogue): string {
  if (!CATEGORY_CODE_RE.test(categoryCode)) {
    throw new CatalogueValidationError(
      `Category code must be 3 uppercase letters, got "${categoryCode}"`,
    );
  }

  const prefix = `${categoryCode}-`;
  const used = new Set<number>();
  for (const item of catalogue.items) {
    if (item.callNumber.startsWith(prefix)) {
      const rest = item.callNumber.slice(prefix.length);
      if (/^\d{4}$/.test(rest)) used.add(Number(rest));
    }
  }

  let max = 0;
  for (const n of used) if (n > max) max = n;

  let next = max + 1;
  if (next > MAX_SEQUENCE) {
    next = 1;
    while (next <= MAX_SEQUENCE && used.has(next)) next++;
    if (next > MAX_SEQUENCE) {
      throw new CatalogueValidationError(
        `No call numbers remain for category code "${categoryCode}"`,
      );
    }
  }

  return `${prefix}${String(next).padStart(4, "0")}`;
}
