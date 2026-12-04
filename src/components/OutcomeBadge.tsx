import type { Outcome } from "../lib/librarian-decision/recommendation";

/** Fixed label for each Outcome (Requirement 5.9). */
export const OUTCOME_BADGE_TEXT: Record<Outcome, string> = {
  "use-existing": "Use what you have",
  "care-repair": "Care or repair",
  buy: "Buy",
  "check-first": "Check first",
};

/** Decorative icon per Outcome; the text label carries the meaning. */
const OUTCOME_ICON: Record<Outcome, string> = {
  "use-existing": "✓",
  "care-repair": "✚",
  buy: "¤",
  "check-first": "!",
};
interface OutcomeBadgeProps {
  outcome: Outcome;
  className?: string;
}

/**
 * Text-label badge for a Recommendation's Outcome. Every Outcome uses the same
 * styling, so `buy` is never more or less prominent than the others (Requirement 5.8).
 */
export function OutcomeBadge({ outcome, className = "" }: OutcomeBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-2 self-start rounded-[3px] bg-[#ecddad] px-3 py-[7px] text-[13px] font-bold leading-[1.45] text-[#62481c] ${className}`}
    >
      <span aria-hidden="true">{OUTCOME_ICON[outcome]}</span>
      <span>{OUTCOME_BADGE_TEXT[outcome]}</span>
    </span>
  );
}

export default OutcomeBadge;
