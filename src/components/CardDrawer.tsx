"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { filterItems } from "../lib/catalogue/search";
import type { Catalogue } from "../lib/catalogue/types";
import { IndexCard } from "./IndexCard";

interface CardDrawerProps {
  catalogue: Catalogue;
}

/**
 * The drawer: a real-time search box over a grid of index cards, each
 * linking to its Detail_View.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6
 */
export function CardDrawer({ catalogue }: CardDrawerProps) {
  const [query, setQuery] = useState("");

  const visible = useMemo(
    () => filterItems(catalogue.items, catalogue.products, query.trim()),
    [catalogue.items, catalogue.products, query],
  );

  return (
    <section aria-label="Card drawer">
      <label className="mb-4 block">
        <span className="mb-1 block font-mono text-sm text-stone-700">Search the drawer</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, category or keyword"
          className="w-full max-w-md rounded-sm border border-stone-500 bg-white px-3 py-2 font-mono text-stone-900"
        />
      </label>

      <p className="mb-3 font-mono text-xs text-stone-600" role="status" aria-live="polite">
        Showing {visible.length} of {catalogue.items.length} cards
      </p>

      {visible.length === 0 ? (
        <p className="font-mono text-stone-700">
          {catalogue.items.length === 0 ? "The drawer is empty." : "No cards match your search."}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => (
            <li key={item.itemId}>
              <Link
                href={`/item/${encodeURIComponent(item.itemId)}`}
                className="block rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <IndexCard
                  item={item}
                  product={
                    Object.prototype.hasOwnProperty.call(catalogue.products, item.productId)
                      ? catalogue.products[item.productId]
                      : undefined
                  }
                  className="transition-transform hover:-translate-y-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default CardDrawer;
