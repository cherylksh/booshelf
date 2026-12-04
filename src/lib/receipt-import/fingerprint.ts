/**
 * Receipt fingerprinting for duplicate detection.
 *
 * Synchronous, plain TypeScript. No Node `crypto`, no `crypto.subtle`, no async.
 * The hash is non-cryptographic: a collision only produces a dismissible
 * Duplicate_Warning.
 */

/** Trim, collapse every run of whitespace to one space, and lowercase. */
export function normalizeReceiptText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * 53-bit cyrb53 hash of the input, returned as a 14-character lowercase hex
 * string (zero-padded). Deterministic for any input, including "".
 */
export function hashString(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const value = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return value.toString(16).padStart(14, "0");
}

/** Receipt_Fingerprint: hash of the normalized text, as lowercase hex. */
export function fingerprint(text: string): string {
  return hashString(normalizeReceiptText(text));
}
