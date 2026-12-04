import { resolveCategoryCode } from "../catalogue/ids";
import type { Catalogue } from "../catalogue/types";

export interface CategoryOption {
  name: string;
  code: string;
}

export interface CategoryOptions {
  /** Existing + starter categories, de-duplicated ignoring case, sorted A to Z. */
  options: CategoryOption[];
  /** Present only when the query matches no option exactly. */
  create?: CategoryOption;
}

export const STARTER_CATEGORIES: readonly string[] = [
  "Kitchen",
  "Tools",
  "Books",
  "Electronics",
  "Clothing",
  "Furniture",
];

/** Trim and collapse internal whitespace. Comparison elsewhere is case-insensitive. */
export function normalizeCategoryName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function key(name: string): string {
  return normalizeCategoryName(name).toLowerCase();
}

function squash(name: string): string {
  return name.replace(/\s+/g, "").toLowerCase();
}

export function categoryOptions(cat: Catalogue, query: string): CategoryOptions {
  // Catalogue spelling wins: add catalogue categories first, then starters.
  const byKey = new Map<string, string>();
  for (const product of Object.values(cat.products)) {
    const name = normalizeCategoryName(product.category.value);
    if (name && !byKey.has(key(name))) byKey.set(key(name), name);
  }
  for (const starter of STARTER_CATEGORIES) {
    const name = normalizeCategoryName(starter);
    if (name && !byKey.has(key(name))) byKey.set(key(name), name);
  }

  const needle = squash(query);
  const options = [...byKey.values()]
    .filter((name) => squash(name).includes(needle))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map((name) => ({ name, code: resolveCategoryCode(cat, name) }));

  const normalized = normalizeCategoryName(query);
  if (normalized === "" || byKey.has(key(normalized))) return { options };
  return { options, create: { name: normalized, code: resolveCategoryCode(cat, normalized) } };
}

function singular(s: string): string {
  return s.length > 3 && s.endsWith("s") ? s.slice(0, -1) : s;
}
/**
 * Finds the existing or starter category an extracted name should file under, or
 * undefined when none fits. Tries, in order: same name ignoring case and spaces,
 * same name ignoring a plural "s", then one name containing the other (names of
 * 4+ letters only, so "Kitchenware" fits "Kitchen" but "Art" matches nothing).
 */
export function matchExistingCategory(cat: Catalogue, name: string): string | undefined {
  const target = squash(normalizeCategoryName(name));
  if (target === "") return undefined;
  const names = categoryOptions(cat, "").options.map((o) => o.name);
  const same = (a: string, b: string) => squash(a) === squash(b);
  return (
    names.find((n) => same(n, name)) ??
    names.find((n) => singular(squash(n)) === singular(target)) ??
    names.find((n) => {
      const s = squash(n);
      return s.length >= 4 && target.length >= 4 && (target.includes(s) || s.includes(target));
    })
  );
}
