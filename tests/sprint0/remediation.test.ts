import assert from "node:assert/strict";
import test from "node:test";
import { exportDraft, downloadName, disposition } from "../../lib/export/download";
import { prepareExport, type Results } from "../../lib/export/claims";
import { reconcileCost } from "../../lib/engines/metrics";
import { isFixture } from "../../lib/engines/evidence";
import { buildDeck } from "../../lib/export/pptx";
import { extractTextFromBuffer } from "../../lib/armory/extract";

const pursuit = { clientName: "Cascadia Outdoor Brands", opportunityName: "Cascadia ERP — QA" };

test("name the buyer by default, mask supplied aliases in an independent copy", () => {
  const input = { understand: { scope: "Cascadia Outdoor Brands and CASCADIA, Driftline [C1]" } } as Results;
  const named = exportDraft(pursuit, input)!;
  assert.equal(named.opportunityName, pursuit.opportunityName);
  assert.match(named.results.understand!.scope, /Cascadia Outdoor Brands/);
  assert.doesNotMatch(named.results.understand!.scope, /\[C1\]/);
  const masked = exportDraft(pursuit, input, true, "Driftline")!;
  assert.doesNotMatch(JSON.stringify(masked), /cascadia|driftline/i);
  assert.match(input.understand!.scope, /\[C1\]/);
  assert.equal(exportDraft({}, input, true), null);
  assert.match(exportDraft({ ...pursuit, opportunityName: "ERP" }, input)!.opportunityName, /Cascadia/);
});

test("both downloads preserve Unicode and block header and path injection", () => {
  for (const kind of ["pptx", "docx"] as const) {
    const name = downloadName("Café — 東京\r\n\"/\\?:*<>|", kind);
    const value = disposition(name);
    assert.doesNotThrow(() => new Response(null, { headers: { "Content-Disposition": value } }));
    assert.doesNotMatch(name, /[\r\n"/\\?:*<>|]/);
    assert.ok(value.endsWith(encodeURIComponent(name)));
    assert.match(value, /%E2%80%94/);
  }
});

test("synthetic sources and unsupported prior claims stay out of the export copy", () => {
  assert.ok(isFixture("Synthetic Preview Only"));
  assert.ok(!isFixture("Project delivery methodology"));
  const input = {
    match: { matches: [{ docName: "Synthetic Preview Only", outcome: "Exercise only" }] },
    strategize: { winThemes: [{ technicalAngle: {
      summary: "Artifacts produced for prior engagements.",
      bullets: [{ body: "Prior work mapped inventory handoffs. We propose interviews." }],
    } }] },
  } as unknown as Results;
  const draft = exportDraft(pursuit, input)!;
  assert.equal(draft.results.match!.matches.length, 0);
  const output = JSON.stringify(prepareExport(draft.results));
  assert.doesNotMatch(output, /prior engagements|inventory handoffs/);
  assert.match(output, /NEEDS INPUT/);
  assert.match(output, /We propose interviews/);
  assert.equal(input.match!.matches.length, 1);
});

test("retain the fourth workstream and its continuation activities", async () => {
  const workstreams = Array.from({ length: 4 }, (_, i) => ({
    name: "Stream " + i, objective: "Plan delivery",
    keyActivities: Array.from({ length: 7 }, (_, j) => "Activity " + i + "-" + j),
  }));
  const deck = await buildDeck({ results: { design: { workstreams } } as Results });
  const text = await extractTextFromBuffer(deck, "deck.pptx");
  for (const stream of workstreams) {
    assert.ok(text.includes(stream.name));
    for (const action of stream.keyActivities) assert.ok(text.includes(action));
  }
});

test("Gateway session already includes billed cancellations", () => {
  const result = reconcileCost(0.5053588, "0.6020")!;
  assert.equal(result.billed, 0.602);
  assert.equal(result.difference?.toFixed(7), "0.0966412");
  assert.equal(reconcileCost(null, "0")?.difference, null);
  for (const value of ["", "-1", "NaN", "Infinity"]) assert.equal(reconcileCost(1, value), null);
});
