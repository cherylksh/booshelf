import Link from "next/link";
import type { Status } from "../lib/catalogue/types";
import type { ConsultedEntry } from "../lib/librarian-decision/consulted-view";
import type { LookupStatus } from "../lib/librarian-decision/context-package";
import { StatusBadge } from "./IndexCard";

interface ConsultedPanelProps {
  /** Entries for the latest answer; empty before the first answer. */
  entries: ConsultedEntry[];
  /** Undefined before the first answer. */
  lookupStatus?: LookupStatus;
  className?: string;
}

const STATUSES: readonly Status[] = ["owned", "lent-out", "broken", "gone"];
const MATCH_LABEL: Record<ConsultedEntry["matchKind"], string> = {
  exact: "Exact match",
  alternative: "Could stand in",
};

/**
 * Consulted_Panel: the cards the librarian looked at and why, numbered to
 * match the [n] references in the answer. Cited entries are marked by text.
 * Each entry links to its Detail_View. Requirements 7.1-7.6.
 */
export function ConsultedPanel({ entries, lookupStatus, className = "" }: ConsultedPanelProps) {
  return (
    <section
      aria-labelledby="consulted-heading"
      className={`flex flex-col gap-5 rounded-[4px] border border-cat-line bg-cat-card p-6 ${className}`}
    >
      <div className="flex flex-col gap-1">
        <h2 id="consulted-heading" className="font-display text-[23px] font-normal leading-[1.45] text-cat-ink">
          Catalogue consulted
        </h2>
        <p className="text-[13px] leading-[1.45] text-cat-muted">The records behind this answer.</p>
      </div>
      <div aria-hidden="true" className="h-px w-full bg-cat-rule" />
      {lookupStatus === undefined ? (
        <p className="text-[13px] leading-[1.45] text-cat-muted">
          When I answer, the cards I looked at appear here, so you can check my working.
        </p>
      ) : lookupStatus === "no-suitable-match" && entries.length === 0 ? (
        <p className="text-[13px] leading-[1.45] text-cat-ink">No suitable item was found.</p>
      ) : null}
      {entries.length > 0 && (
        <ul className="flex flex-col gap-4">
          {entries.map((entry, i) => (
            <li
              key={entry.itemId}
              className="flex flex-col items-start gap-3 rounded-[3px] border border-[#cbbda4] bg-[#f3ebd8] p-[18px]"
            >
              <div className="flex w-full items-start gap-3">
                <p className="flex-1 font-typewriter text-[13px] font-bold leading-[1.45] text-cat-ink">
                  [{i + 1}] {entry.callNumber || "No call number"}
                </p>
                {entry.cited && (
                  <span className="bg-[#e0e7d8] px-[7px] py-[3px] font-typewriter text-[11px] font-bold leading-[1.45] text-cat-green">
                    cited
                  </span>
                )}
              </div>
              <p className="font-display text-[22px] leading-[1.45] text-cat-ink">
                {entry.productName || "Unknown product"}
              </p>
              {(STATUSES as readonly string[]).includes(entry.status) ? (
                <StatusBadge status={entry.status as Status} />
              ) : (
                <p className="text-xs font-bold text-cat-muted">Status: {entry.status || "unknown"}</p>
              )}
              <p className="text-[13px] leading-[1.45] text-cat-ink">{entry.reason}</p>
              <p className="font-typewriter text-[11px] leading-[1.45] text-cat-muted">{MATCH_LABEL[entry.matchKind]}</p>
              <Link
                href={`/item/${encodeURIComponent(entry.itemId)}`}
                className="rounded-[3px] border border-cat-field bg-cat-card px-[15px] py-[11px] text-[13px] font-bold leading-[1.45] text-cat-ink hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
              >
                View catalogue card
                <span className="sr-only">: {entry.productName || entry.callNumber}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div aria-hidden="true" className="h-px w-full bg-cat-line" />
      <div className="flex flex-col gap-[7px]">
        <p className="font-typewriter text-[11px] font-bold leading-[1.45] text-cat-muted">GROUNDED IN YOUR HOUSEHOLD</p>
        <p className="text-[13px] leading-[1.45] text-cat-muted">
          No shopping links. No sponsored suggestions. Just your catalogue and a little care.
        </p>
      </div>
    </section>
  );
}

export default ConsultedPanel;
