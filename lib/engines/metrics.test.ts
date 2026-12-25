import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { stageStats, CONTEXT_LIMIT } from "./metrics";
import { RunDetails } from "../../components/run-details";
import { encodePursuit, decodePursuit, OversizedPursuit } from "../pursuit/record";

const usage = {
  inputTokens: 1000, outputTokens: 100, totalTokens: 1100,
  inputTokenDetails: { noCacheTokens: 400, cacheReadTokens: 500, cacheWriteTokens: 100 },
  outputTokenDetails: { textTokens: 100, reasoningTokens: 0 },
};
const model = "anthropic/claude-sonnet-5";
test("cost counts cache tokens once, includes retries and handles unknown values", () => {
  const start = Date.now();
  assert.equal(stageStats(model,start,[usage]).cost, 0.00215);
  assert.equal(stageStats(model+".6",start,[usage,usage]).cost, 0.0042);
  assert.equal(stageStats("other/model",start,[usage]).cost, null);
  assert.equal(stageStats(model,start,[undefined,usage]).cost, null);
});
test("run summary, elapsed time and context warning", () => {
  const stage = {status:"done", stats: { ...stageStats(model, Date.now(), [usage]), elapsedMs: 5000 }};
  const stages = { understand:stage, strategize:stage, match:stage, design:stage, create:stage };
  const render = (length:number) => renderToStaticMarkup(React.createElement(RunDetails, {stages, length, matches:0, gaps:2}));
  assert.doesNotMatch(render(CONTEXT_LIMIT),/Partial analysis/);
  const html=render(CONTEXT_LIMIT+1);
  assert.match(html,/Partial analysis/);
  assert.match(html,/70,000/);
  assert.match(html,/5.0s elapsed/);
  assert.match(html,/0 matches · 2 gaps/);
  assert.match(html,/0.011 estimated/);
});
test("legacy and compressed record round trips with owner, oversized data rejected", () => {
  for (const size of [10,80000]) {
    const record={ ownerId:"owner", body:"x".repeat(size) };
    const encoded=encodePursuit(record);
    assert.ok(size>1000 ? encoded.pursuitGzip : encoded.pursuit);
    assert.deepEqual(decodePursuit(encoded),record);
  }
  assert.throws(()=>encodePursuit({body:randomBytes(80000).toString("base64")}),OversizedPursuit);
});
