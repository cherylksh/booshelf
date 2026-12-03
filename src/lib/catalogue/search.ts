import type { ItemUnit, Product } from "./types";

/**
 * Filter items by a case-insensitive substring match against the product
 * name, category, or any keyword. An empty query returns every item.
 * Items whose product cannot be resolved never match a non-empty query.
 *
 * Requirements: 7.3, 7.4, 7.6
 */
export function filterItems(
  items: ItemUnit[],
  products: Record<string, Product>,
  query: string,
): ItemUnit[] {
  if (query === "") return items.slice();

  const needle = query.toLowerCase();

  return items.filter((item) => {
    const product = Object.prototype.hasOwnProperty.call(products, item.productId)
      ? products[item.productId]
      : undefined;
    if (!product) return false;

    return (
      product.name.value.toLowerCase().includes(needle) ||
      product.category.value.toLowerCase().includes(needle) ||
      product.keywords.value.some((k) => k.toLowerCase().includes(needle))
    );
  });
}
