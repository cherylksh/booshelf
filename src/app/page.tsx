"use client";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { ConsultedPanel } from "../components/ConsultedPanel";
import { OutcomeBadge } from "../components/OutcomeBadge";
import { ProposedUpdateCard } from "../components/ProposedUpdateCard";
import { SiteFooter } from "../components/SiteFooter";
import { SiteNav } from "../components/SiteNav";
import type { Catalogue } from "../lib/catalogue/types";
import { useCatalogue } from "../lib/catalogue/useCatalogue";
import { describeConsultedPanel, type ConsultedEntry } from "../lib/librarian-decision/consulted-view";
import { failureMessage } from "../lib/librarian-decision/decision-service";
import {
  MAX_NEED_LENGTH,
  useLibrarianConversation,
  type ConversationTurn,
} from "../lib/librarian-decision/conversation";

const NO_CARE_INFO = "No care information is available for this product.";
const FINAL_DECISION_NOTE =
  "The librarian only suggests. You make the final decision, and nothing is bought, booked or repaired for you.";
const DATA_USE_NOTE =
  "Questions sent to the librarian may be used by Google to improve its products. Please keep demonstration content made up.";
const AI_NOTE = "AI guidance can be mistaken. Check uncertain details and follow item-specific instructions.";
const INPUT_MESSAGE = {
  empty: "Please type a question first.",
  "too-long": `Questions are limited to ${MAX_NEED_LENGTH.toLocaleString("en-US")} characters. Please shorten it.`,
} as const;

/** What the librarian can help with, one example per outcome. Icons are decorative; the label carries meaning. */
const ASK_GUIDE = [
  { icon: "✓", label: "Use what you have", body: "Find something you already own that does the job.", example: "Do I have anything to cook pasta in?" },
  { icon: "✚", label: "Care or repair", body: "Get the care guide for a thing that needs attention.", example: "My kettle is limescaled. What should I do?" },
  { icon: "!", label: "Check first", body: "Spot what to confirm before you plan around it.", example: "Do I need to buy new gear for a camping weekend?" },
  { icon: "¤", label: "Buy", body: "Hear when nothing you own fits, so buying makes sense.", example: "Is there anything I could use as a desk lamp?" },
] as const;

const card = "rounded-[3px] bg-cat-card";
const tray =
  "rounded-md border-2 border-cat-wood bg-gradient-to-b from-[#724b34] via-[#93684a] to-[#775038] p-4";
const eyebrow = "font-typewriter text-xs font-bold uppercase leading-[1.45] text-cat-muted";
const secondaryBtn =
  "rounded-[3px] border border-cat-field bg-cat-card px-[15px] py-[11px] text-[13px] font-bold leading-[1.45] text-cat-ink hover:bg-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green";
const primaryBtn =
  "shrink-0 rounded-[3px] border border-cat-green bg-cat-green px-[15px] py-[11px] text-[13px] font-bold leading-[1.45] text-[#fff9eb] hover:bg-[#3a5d4d] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green focus-visible:ring-offset-2";

function safeHref(value: string): string | null {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

function linkLabel(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return url;
  }
}

function itemName(cat: Catalogue, itemId: string): string {
  const item = cat.items.find((i) => i.itemId === itemId);
  const product = item ? cat.products[item.productId] : undefined;
  const name = product?.name.value;
  return [name, item?.callNumber].filter(Boolean).join(" ") || itemId;
}

/** Display only: the first sentence reads as the headline, the rest as body text. */
function splitExplanation(text: string): { headline: string; body: string } {
  const match = text.match(/^([^]+?[.!?])\s+([^]+)$/);
  return match ? { headline: match[1], body: match[2] } : { headline: text, body: "" };
}

type RecommendationTurn = Extract<ConversationTurn, { kind: "recommendation" }>;

function CareSection({ turn, cat }: { turn: RecommendationTurn; cat: Catalogue }) {
  const { recommendation } = turn;
  if (recommendation.outcome !== "care-repair") return null;
  const options = recommendation.careOptions ?? [];
  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className="h-px w-full bg-cat-line" />
      <h3 className={eyebrow}>Care before next time</h3>
      {options.length === 0 && <p className="text-sm font-bold text-cat-ink">General advice</p>}
      <ul className="flex flex-col gap-2 text-sm leading-[1.45] text-cat-ink">
        {recommendation.citedItemIds.map((id) => {
          const forItem = options.filter((o) => o.itemId === id);
          return (
            <li key={id} className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <span className="font-bold">{itemName(cat, id)}:</span>
              {forItem.length === 0 ? (
                <span className="italic text-cat-muted">{NO_CARE_INFO}</span>
              ) : (
                forItem.map((o, i) => {
                  const href = safeHref(o.careLink);
                  return href ? (
                    <a
                      key={`${o.careLink}-${i}`}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[13px] font-bold text-cat-green underline"
                    >
                      Care guide: {linkLabel(href)}
                      <span aria-hidden="true">  ↗</span>
                    </a>
                  ) : (
                    <span key={`${o.careLink}-${i}`}>{o.careLink} (not a valid link)</span>
                  );
                })
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "YOU" label over a right-aligned question bubble. */
function YouSaid({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-end gap-2">
      <p className="font-typewriter text-xs font-bold leading-[1.45] text-cat-muted">YOU</p>
      <p className="w-full max-w-[700px] rounded-[6px] bg-[#e4dfcf] px-[22px] py-[18px] text-[17px] leading-[1.45] text-cat-ink">
        {text}
      </p>
    </div>
  );
}

/** A librarian card in the wooden tray, with the attribution line and red index rule. */
function LibrarianCard({ meta, children, label }: { meta?: string; children: ReactNode; label?: string }) {
  return (
    <div className={tray}>
      <article aria-label={label} className={`${card} flex flex-col gap-[18px] px-[26px] py-6 text-[15px] leading-[1.45] text-cat-ink`}>
        <div className="flex items-start gap-[10px] text-xs leading-[1.45] text-cat-muted">
          <p className="font-typewriter font-bold">YOUR LIBRARIAN</p>
          {meta ? <p className="flex-1 text-right font-typewriter">{meta}</p> : null}
        </div>
        <div aria-hidden="true" className="h-px w-full bg-cat-rule" />
        {children}
      </article>
    </div>
  );
}

function Welcome({ itemCount, onPick }: { itemCount: number | null; onPick: (q: string) => void }) {
  return (
    <LibrarianCard
      label="Welcome from the librarian"
      meta={itemCount === null ? undefined : `${itemCount} card${itemCount === 1 ? "" : "s"} in your drawer`}
    >
      <p className="font-display text-[26px] leading-[1.45]">Good to see you. What do you need?</p>
      <p>
        Tell me what you are planning, or what has gone wrong. I will look through your catalogue first, then
        suggest one of four next steps and show you the cards I used.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {ASK_GUIDE.map((g) => (
          <li key={g.label} className="flex flex-col gap-1 rounded-[3px] border border-cat-line bg-[#f3ebd8] p-4">
            <p className="flex items-center gap-2 text-[13px] font-bold text-cat-ink">
              <span aria-hidden="true" className="text-cat-green">{g.icon}</span>
              {g.label}
            </p>
            <p className="text-[13px] text-cat-muted">{g.body}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3">
        <p className={eyebrow}>Try asking</p>
        <div className="flex flex-wrap gap-[10px]">
          {ASK_GUIDE.map((g) => (
            <button key={g.example} type="button" onClick={() => onPick(g.example)} className={secondaryBtn}>
              {g.example}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-cat-muted">{FINAL_DECISION_NOTE}</p>
    </LibrarianCard>
  );
}

/**
 * Ask_Screen: ask the librarian a question about the Catalogue.
 *
 * Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 4.4, 4.5, 4.7, 5.8, 5.9, 5.10, 8.2, 8.4, 8.6, 9.5, 11.2, 11.7
 */
function AskScreen({ onNewConversation }: { onNewConversation: () => void }) {
  const cat = useCatalogue();
  const conv = useLibrarianConversation(cat);
  const { state } = conv;
  const [need, setNeed] = useState("");
  const [replyText, setReplyText] = useState("");
  const needRef = useRef<HTMLTextAreaElement>(null);

  const ready = !cat.loading && cat.catalogue !== null;
  const asking = state.stage === "asking";
  const awaitingReply = state.stage === "awaiting-reply";
  const canAsk = ready && !asking && !awaitingReply;
  const lastRecommendationIndex = state.turns.map((t) => t.kind).lastIndexOf("recommendation");

  function submitNeed(e: FormEvent) {
    e.preventDefault();
    if (!canAsk) return;
    conv.ask(need);
    setNeed("");
  }

  function submitReply(e: FormEvent) {
    e.preventDefault();
    if (!ready || !awaitingReply) return;
    conv.reply(replyText);
    setReplyText("");
  }

  function pickSuggestion(q: string) {
    setNeed(q);
    needRef.current?.focus();
  }

  const inputMessage = state.inputError ? INPUT_MESSAGE[state.inputError] : null;
  const pending = state.pendingProposedUpdate;
  const pendingItem = pending && cat.catalogue ? cat.catalogue.items.find((i) => i.itemId === pending.itemId) : undefined;
  const pendingProduct = pendingItem && cat.catalogue ? cat.catalogue.products[pendingItem.productId] : undefined;

  const latest = lastRecommendationIndex >= 0 ? (state.turns[lastRecommendationIndex] as RecommendationTurn) : null;
  const latestEntries: ConsultedEntry[] =
    latest && cat.catalogue ? describeConsultedPanel(cat.catalogue, latest.context, latest.recommendation) : [];

  return (
    <div className="flex min-h-screen flex-col bg-cat-page text-cat-ink">
      <SiteNav />
      <main className="flex flex-1 flex-col gap-7 px-6 pb-8 pt-10 md:px-14">
        <header className="flex flex-wrap items-center gap-5">
          <div className="flex min-w-0 flex-1 flex-col gap-[6px] leading-[1.45]">
            <p className="font-typewriter text-xs font-bold text-cat-muted">THE HOUSEHOLD REFERENCE DESK</p>
            <h1 className="font-display text-[34px] font-normal text-cat-ink">Ask the librarian.</h1>
            <p className="text-[15px] text-cat-muted">A little guidance from the things you already own.</p>
          </div>
          <button type="button" onClick={onNewConversation} disabled={state.turns.length === 0} className={secondaryBtn}>
            New conversation
          </button>
        </header>

        {cat.loading && (
          <p role="status" className="font-typewriter text-cat-muted">
            Loading your catalogue…
          </p>
        )}
        {!cat.loading && !cat.catalogue && (
          <p role="alert" className="text-sm text-red-800">
            Your catalogue could not be loaded, so questions are unavailable.
          </p>
        )}

        <div className="flex flex-col gap-7 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <section aria-label="Conversation" className="flex flex-col gap-5">
              {state.turns.length === 0 && !cat.loading && (
                <Welcome itemCount={cat.catalogue ? cat.catalogue.items.length : null} onPick={pickSuggestion} />
              )}
              {state.turns.map((turn, index) => {
                switch (turn.kind) {
                  case "need":
                  case "reply":
                    return <YouSaid key={index} text={turn.text} />;
                  case "clarifying-question":
                    return (
                      <div key={index} className="flex flex-col items-start gap-2">
                        <p className="font-typewriter text-xs font-bold leading-[1.45] text-cat-muted">YOUR LIBRARIAN ASKS</p>
                        <p className="w-full max-w-[700px] rounded-[6px] border border-cat-line bg-cat-card px-[22px] py-[18px] text-[17px] leading-[1.45] text-cat-ink">
                          {turn.question}
                        </p>
                      </div>
                    );
                  case "decision-failure":
                    return (
                      <div key={index} role="alert" className={`${card} flex flex-col items-start gap-3 border border-cat-field p-5 text-sm`}>
                        <p>{failureMessage(turn.reason)}</p>
                        {index === state.turns.length - 1 && state.stage === "failed" && (
                          <button type="button" onClick={conv.retry} className={secondaryBtn}>
                            Try again
                          </button>
                        )}
                      </div>
                    );
                  case "recommendation": {
                    const catalogue = cat.catalogue;
                    const consulted = turn.context.matchedItems.length;
                    const entries = catalogue ? describeConsultedPanel(catalogue, turn.context, turn.recommendation) : [];
                    const { headline, body } = splitExplanation(turn.recommendation.explanation);
                    return (
                      <LibrarianCard
                        key={index}
                        label="Librarian answer"
                        meta={`${consulted} card${consulted === 1 ? "" : "s"} consulted`}
                      >
                        <OutcomeBadge outcome={turn.recommendation.outcome} />
                        {turn.context.lookupStatus === "no-suitable-match" && (
                          <p className="text-sm font-bold">No such item found in your Booshelf.</p>
                        )}
                        <p className="font-display text-[26px] leading-[1.45]">{headline}</p>
                        {body ? <p>{body}</p> : null}
                        {entries.some((e) => e.cited) && (
                          <ul className="flex flex-col gap-3 text-sm">
                            {entries.map((e, i) =>
                              e.cited ? (
                                <li key={e.itemId}>
                                  [{i + 1}] {e.productName || "Unknown product"}
                                  {e.callNumber ? ` · ${e.callNumber}` : ""} — {e.reason}
                                </li>
                              ) : null,
                            )}
                          </ul>
                        )}
                        {catalogue && <CareSection turn={turn} cat={catalogue} />}
                        {index === lastRecommendationIndex && pending && (
                          <ProposedUpdateCard
                            update={pending}
                            callNumber={pendingItem?.callNumber}
                            productName={pendingProduct?.name.value}
                            onConfirm={() => void conv.confirmUpdate()}
                            onDismiss={conv.dismissUpdate}
                          />
                        )}
                        {index === lastRecommendationIndex && conv.updateError && (
                          <p role="alert" className="text-sm text-red-800">
                            {conv.updateError}
                          </p>
                        )}
                      </LibrarianCard>
                    );
                  }
                }
              })}
              {asking && (
                <LibrarianCard label="The librarian is looking">
                  <p role="status" className="font-display text-[22px] leading-[1.45]">
                    <span aria-hidden="true" className="mr-2 inline-block text-cat-green motion-safe:animate-pulse">◇</span>
                    The librarian is looking…
                  </p>
                </LibrarianCard>
              )}
            </section>

            {awaitingReply ? (
              <form onSubmit={submitReply} className="flex flex-col gap-2">
                <div className="flex items-center gap-4 rounded-[4px] border border-[#93836b] bg-cat-card px-[18px] py-[14px] focus-within:ring-2 focus-within:ring-cat-green">
                  <label htmlFor="reply" className="sr-only">
                    Your answer
                  </label>
                  <input
                    id="reply"
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    disabled={!ready}
                    placeholder="Your answer…"
                    className="min-w-0 flex-1 bg-transparent text-[15px] leading-[1.45] text-cat-ink placeholder:text-cat-muted focus:outline-none"
                  />
                  <button type="submit" disabled={!ready} className={primaryBtn}>
                    Send answer
                  </button>
                </div>
                {inputMessage && (
                  <p role="alert" className="text-sm text-red-800">
                    {inputMessage}
                  </p>
                )}
              </form>
            ) : (
              <form onSubmit={submitNeed} className="flex flex-col gap-2">
                <div className="flex items-center gap-4 rounded-[4px] border border-[#93836b] bg-cat-card px-[18px] py-[14px] focus-within:ring-2 focus-within:ring-cat-green">
                  <label htmlFor="need" className="sr-only">
                    What do you need?
                  </label>
                  <textarea
                    id="need"
                    ref={needRef}
                    value={need}
                    onChange={(e) => setNeed(e.target.value)}
                    disabled={!canAsk}
                    rows={1}
                    placeholder="Ask about your things…"
                    aria-describedby={inputMessage ? "need-error" : undefined}
                    className="min-w-0 flex-1 resize-none bg-transparent text-[15px] leading-[1.45] text-cat-ink placeholder:text-cat-muted focus:outline-none disabled:text-cat-muted"
                  />
                  <button type="submit" disabled={!canAsk} className={primaryBtn}>
                    {asking ? "Asking…" : "Send question"}
                  </button>
                </div>
                {inputMessage && (
                  <p id="need-error" role="alert" className="text-sm text-red-800">
                    {inputMessage}
                  </p>
                )}
              </form>
            )}
            <div className="flex flex-col gap-1 text-xs leading-[1.45] text-cat-muted">
              <p>{AI_NOTE}</p>
              <p>{DATA_USE_NOTE}</p>
            </div>
          </div>

          <aside className="w-full lg:w-[420px] lg:shrink-0">
            <ConsultedPanel entries={latestEntries} lookupStatus={latest?.context.lookupStatus} />
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** Landing page. "New conversation" remounts the screen, which starts a fresh conversation. */
export default function AskPage() {
  const [session, setSession] = useState(0);
  return <AskScreen key={session} onNewConversation={() => setSession((s) => s + 1)} />;
}
