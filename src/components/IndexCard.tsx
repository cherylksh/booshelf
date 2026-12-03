import type { ItemUnit, Product, Status } from "../lib/catalogue/types";
import { CallNumber } from "./CallNumber";

const STATUS_DISPLAY: Record<Status, { label: string; icon: string }> = {
  owned: { label: "Owned", icon: "✔" },
  "lent-out": { label: "Lent out", icon: "↗" },
  broken: { label: "Broken", icon: "✖" },
  gone: { label: "Gone", icon: "∅" },
};

/** Status badge: always text plus icon, never colour alone. */
export function StatusBadge({ status }: { status: Status }) {
  const { label, icon } = STATUS_DISPLAY[status];
  return (
    <span className="inline-flex items-center gap-1 rounded border border-stone-700 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-stone-900">
      <span aria-hidden="true">{icon}</span>
      <span>Status: {label}</span>
    </span>
  );
}

interface IndexCardProps {
  item: ItemUnit;
  /** Undefined for an orphaned item; a placeholder name is shown. */
  product: Product | undefined;
  className?: string;
}

/** One cream index card with a red header line (Requirements 5.5, 7.1, 7.2). */
export function IndexCard({ item, product, className = "" }: IndexCardProps) {
  return (
    <article
      className={`flex aspect-[5/3] flex-col overflow-hidden rounded-sm border border-stone-400 bg-amber-50 shadow-md ${className}`}
    >
      <header className="flex items-start justify-between gap-2 border-b-2 border-red-700 px-3 pb-1 pt-2">
        <span className="font-mono text-xs uppercase tracking-wide text-stone-700">Booshelf</span>
        <CallNumber value={item.callNumber} />
      </header>
      <div className="flex flex-1 flex-col justify-between gap-2 px-3 py-2">
        <div>
          <h2 className="font-mono text-base font-bold leading-snug text-stone-900">
            {product ? product.name.value : "Unknown product"}
          </h2>
          <p className="font-mono text-sm text-stone-700">
            {product ? product.category.value : "Unknown category"}
          </p>
        </div>
        <div>
          <StatusBadge status={item.status.value} />
        </div>
      </div>
    </article>
  );
}

export default IndexCard;
