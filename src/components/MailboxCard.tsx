import { useId } from "react";

/**
 * Static "coming soon" placeholder. Makes no network request and asks for no
 * credentials. The connect control is a real, focusable button that is
 * `aria-disabled`, with the disabled state also stated in its visible text.
 *
 * Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6
 */
export function MailboxCard() {
  const titleId = useId();
  const noteId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="rounded-[4px] border border-[#bfb9ae] bg-[#e3e0d8] px-6 py-[22px] text-[13px] leading-[1.4] text-[#5d5a53]"
    >
      <p className="mb-3 whitespace-pre font-typewriter text-[11px] font-bold">{"✉  NOT AVAILABLE YET"}</p>
      <h2 id={titleId} className="mb-3 font-display text-xl font-normal">
        Connect your mailbox (coming soon)
      </h2>
      <p className="mb-2">One day, receipts can find their own way here. For now, paste them above.</p>
      <p>
        Reading purchase-confirmation emails automatically is planned, but it is not available yet. When it
        arrives, a connected mailbox would feed the same intake pipeline as the receipt text you paste today.
      </p>
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={noteId}
        onClick={(e) => e.preventDefault()}
        className="mt-3 cursor-not-allowed rounded-[3px] border border-[#bfb9ae] bg-[#d6d2c8] px-4 py-[10px] text-[13px] font-bold text-[#5d5a53]"
      >
        Connect mailbox (not available yet)
      </button>
      <p id={noteId} className="mt-2 text-xs text-[#5d5a53]">
        This button is disabled. Paste receipt text above instead.
      </p>
    </section>
  );
}
