import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../src/app/api/ask/route";
import { SAMPLE_CATALOGUE } from "../../src/lib/catalogue/store";
import { buildCandidateFacts, buildCandidateSet } from "../../src/lib/librarian-decision/candidates";

const NEED = "I want to cook a steak";

function geminiReply(json: unknown): Response {
  return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] });
}

function post(body: unknown): Promise<Response> {
  return POST(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify(body) }));
}

describe("POST /api/ask", () => {
  const facts = buildCandidateFacts(SAMPLE_CATALOGUE, buildCandidateSet(SAMPLE_CATALOGUE, NEED));
  const itemId = facts[0].itemId;

  beforeEach(() => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("accepts real candidateFacts (status is a plain string) and returns a recommendation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        geminiReply({
          matchedItems: [{ itemId, matchKind: "exact", reason: "fits the need", facts: [] }],
          careOptions: [],
          unknowns: [],
          lookupStatus: "matches-found",
        }),
      )
      .mockResolvedValueOnce(
        geminiReply({ outcome: "use-existing", explanation: "Use what you have.", citedItemIds: [itemId] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const res = await post({ need: NEED, candidateFacts: facts });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.recommendation.outcome).toBe("use-existing");
    expect(body.recommendation.citedItemIds).toEqual([itemId]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects an unknown status string with 400 invalid_request", async () => {
    const res = await post({ need: NEED, candidateFacts: [{ ...facts[0], status: "stolen" }] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_request");
  });

  it("rejects the old object-shaped status with 400", async () => {
    const res = await post({ need: NEED, candidateFacts: [{ ...facts[0], status: { value: "owned" } }] });
    expect(res.status).toBe(400);
  });
});
