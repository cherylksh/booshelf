import { describe, expect, it } from "vitest";
import { validateContextPackage } from "../../src/lib/librarian-decision/context-package";
import { failureMessage, type DecisionFailureReason } from "../../src/lib/librarian-decision/decision-service";
import { parseRecommendation } from "../../src/lib/librarian-decision/recommendation";
import { toDecisionFailureReason } from "../../src/lib/librarian-decision/conversation";

describe("null handling", () => {
  it("treats null optional keys as absent in a recommendation", () => {
    const r = parseRecommendation({
      outcome: "buy",
      explanation: "Nothing owned fits.",
      citedItemIds: [],
      proposedUpdate: null,
      clarifyingQuestion: null,
      careOptions: null,
    });
    expect("failure" in r).toBe(false);
  });
  it("still rejects a real schema violation", () => {
    expect(parseRecommendation({ outcome: "nope" })).toEqual({ failure: "schema-mismatch" });
  });
  it("ignores null top-level keys in a context package", () => {
    const c = validateContextPackage({
      matchedItems: [],
      careOptions: [],
      unknowns: [],
      lookupStatus: "no-suitable-match",
      extra: null,
    });
    expect("failure" in c).toBe(false);
  });
});

describe("failureMessage", () => {
  const reasons: DecisionFailureReason[] = ["network", "timeout", "quota", "schema-mismatch", "no-valid-citation"];
  it("gives a distinct fixed message per reason", () => {
    expect(new Set(reasons.map((r) => failureMessage(r))).size).toBe(reasons.length);
  });
  it("passes the specific reason through the client mapping", () => {
    for (const r of reasons) expect(toDecisionFailureReason({ error: r, status: 503 })).toBe(r);
  });
});
