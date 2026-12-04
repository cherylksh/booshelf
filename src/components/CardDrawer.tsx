"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { filterItems } from "../lib/catalogue/search";
import type { Catalogue } from "../lib/catalogue/types";
import { IndexCard } from "./IndexCard";

interface CardDrawerProps {
  catalogue: Catalogue;
  /** Buttons shown beside the search box (styling slot supplied by the page). */
  actions?: ReactNode;
}

function categoryOf(catalogue: Catalogue, productId: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(catalogue.products, productId)
    ? catalogue.products[productId].category.value
    : undefined;
}

/**
 * The drawer: a real-time search box and category filter over a grid of
 * index cards, each linking to its Detail_View.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6
 */
export function CardDrawer({ catalogue, actions }: CardDrawerProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);

  /** Categories with their item counts, largest first. */
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of catalogue.items) {
      const name = categoryOf(catalogue, item.productId);
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [catalogue]);

  const visible = useMemo(() => {
    const matches = filterItems(catalogue.items, catalogue.products, query.trim());
    return category === null
      ? matches
      : matches.filter((item) => categoryOf(catalogue, item.productId) === category);
  }, [catalogue, query, category]);

  const chip = "rounded-[3px] px-[14px] py-2 font-typewriter text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green";

  return (
    <section aria-label="Card drawer" className="flex flex-col gap-7">
      <div className="flex flex-wrap items-start gap-3">
        <label className="relative block min-w-[240px] flex-1">
          <span className="sr-only">Search the drawer</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/figma/search.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute left-[18px] top-1/2 size-5 -translate-y-1/2"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search items, rooms or call numbers"
            className="w-full rounded-[4px] border border-cat-field bg-cat-card py-[13px] pl-[50px] pr-[18px] text-sm leading-[1.4] text-cat-ink placeholder:text-cat-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
          />
        </label>
        {actions}
      </div>

      <div className="flex flex-wrap items-center gap-[10px]">
        <button
          type="button"
          aria-pressed={category === null}
          onClick={() => setCategory(null)}
          className={`${chip} ${
            category === null ? "bg-cat-green font-bold text-cat-card" : "text-cat-ink hover:bg-cat-edge/40"
          }`}
        >
          All items <span className="ml-1">{catalogue.items.length}</span>
        </button>
        {categories.map(([name, count]) => (
          <button
            key={name}
            type="button"
            aria-pressed={category === name}
            onClick={() => setCategory(name)}
            className={`${chip} ${
              category === name ? "bg-cat-green font-bold text-cat-card" : "text-cat-ink hover:bg-cat-edge/40"
            }`}
          >
            {name} <span className="ml-1">{count}</span>
          </button>
        ))}
        <p
          className="ml-auto font-typewriter text-xs leading-[1.4] text-cat-muted"
          role="status"
          aria-live="polite"
        >
          Showing {visible.length} of {catalogue.items.length} cards
        </p>
      </div>

      {visible.length === 0 ? (
        <p className="font-typewriter text-cat-muted">
          {catalogue.items.length === 0 ? "The drawer is empty." : "No cards match your search."}
        </p>
      ) : (
        <div className="relative overflow-hidden rounded-lg border-[3px] border-cat-wood bg-linear-to-b from-[#724b34] via-[#93684a] to-[#775038] px-6 pb-5 pt-6 shadow-[inset_0_5px_12px_rgba(36,18,8,0.24)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/figma/wood-grain.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full max-w-none object-cover"
          />
          <ul className="relative grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((item) => (
              <li key={item.itemId}>
                <Link
                  href={`/item/${encodeURIComponent(item.itemId)}`}
                  className="block h-full rounded-[3px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-card focus-visible:ring-offset-2 focus-visible:ring-offset-cat-wood"
                >
                  <IndexCard
                    item={item}
                    product={
                      Object.prototype.hasOwnProperty.call(catalogue.products, item.productId)
                        ? catalogue.products[item.productId]
                        : undefined
                    }
                    className="h-full transition-transform hover:-translate-y-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
          <div className="relative mt-5 flex justify-center">
            <p className="whitespace-pre rounded-[3px] border-2 border-[#453421] bg-[#d6bd87] px-7 py-[9px] font-typewriter text-xs font-bold leading-[1.4] text-[#3e3020]">
              THINGS WORTH KEEPING
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/figma/cobweb.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2 right-2 size-[86px]"
          />
        </div>
      )}
    </section>
  );
}

export default CardDrawer;
