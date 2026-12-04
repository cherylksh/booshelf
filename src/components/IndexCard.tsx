import type { ItemUnit, Product, Status } from "../lib/catalogue/types";
import { CallNumber } from "./CallNumber";

const STATUS_DISPLAY: Record<Status, { label: string; icon: string; tone: string }> = {
  owned: { label: "Owned", icon: "✓", tone: "bg-[#e3e9db] text-[#344631]" },
  "lent-out": { label: "Lent out", icon: "↗", tone: "bg-[#ece2cb] text-[#68501e]" },
  broken: { label: "Broken", icon: "!", tone: "bg-[#f1ddd5] text-[#833a2d]" },
  gone: { label: "Gone", icon: "−", tone: "bg-[#e4e0d8] text-[#514c43]" },
};

/** Status badge: always text plus icon, never colour alone. */
export function StatusBadge({ status }: { status: Status }) {
  const { label, icon, tone } = STATUS_DISPLAY[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-[7px] whitespace-nowrap rounded-[3px] px-[10px] py-[5px] font-bold ${tone}`}
    >
      <span aria-hidden="true" className="text-[13px]">
        {icon}
      </span>
      <span className="text-xs">
        <span className="sr-only">Status: </span>
        {label}
      </span>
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
  const note = [item.ownerLabel.value, item.condition?.value]
    .filter(Boolean)
    .join(" · ");
  return (
    <article
      className={`flex min-h-[230px] flex-col gap-3 rounded-[3px] border border-cat-edge bg-cat-card px-[22px] pb-[18px] pt-[17px] shadow-[0_4px_5px_rgba(38,20,10,0.22)] ${className}`}
    >
      <header className="flex items-center gap-2">
        <CallNumber value={item.callNumber} className="flex-1" />
        <StatusBadge status={item.status.value} />
      </header>
      <div aria-hidden="true" className="h-px w-full bg-cat-rule" />
      <h2 className="font-display text-[23px] font-normal leading-[1.4] text-cat-ink">
        {product ? product.name.value : "Unknown product"}
      </h2>
      <p className="font-typewriter text-xs font-bold uppercase leading-[1.4] text-cat-muted">
        {product ? product.category.value : "Unknown category"}
      </p>
      <div className="mt-auto flex flex-col gap-[5px] leading-[1.4]">
        {item.status.value === "gone" ? (
          <p className="text-sm text-cat-ink">No longer in the house</p>
        ) : (
          item.location && (
            <p className="text-sm text-cat-ink first-letter:uppercase">{item.location.value}</p>
          )
        )}
        <p className="font-typewriter text-xs text-cat-muted first-letter:uppercase">{note}</p>
      </div>
    </article>
  );
}

export default IndexCard;
