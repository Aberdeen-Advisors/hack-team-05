// node --import tsx scripts/check-early-failures.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- isolate the upstream SDK in this standalone test */
const assert = require("node:assert/strict");
const fs = require("node:fs");
delete process.env.AI_GATEWAY_API_KEY;
delete process.env.VERCEL_OIDC_TOKEN;
delete process.env.PURSUIT_MODEL;
global.fetch = async () => { throw Error("offline fixture"); };
const { parseRfp } = require("../lib/rfp/parse.ts");
const { orchestrate } = require("../lib/engines/orchestrate.ts");
const { runUnderstand } = require("../lib/engines/run.ts");

async function check() {
  const file = "wayfarer-market-rfp.pdf";
  const short = await parseRfp(fs.readFileSync("reference/mock-rfps/" + file), file);
  const long = await parseRfp(Buffer.from("Test document ".repeat(6000)), "long.txt");
  for (const rfp of [short, long]) {
    const events = [];
    await assert.rejects(orchestrate({rfp}, e => events.push(e)));
    assert.deepEqual(events.map(e=>e.type),["engine.start","engine.error"]);
    assert.equal(events[1].engine,"understand");
    assert.equal(events[1].stats.missing,true);
    assert.match(events[1].error,/AI Gateway.*authentication/i);
    assert.doesNotMatch(events[1].error,/Bearer|Wayfarer|Test document/i);
  }
  await assert.rejects(runUnderstand({rfp:short}), /AI Gateway.*authentication/i);
  console.log("Understand identifies unavailable Gateway authentication on PDF and long text.");
}
check().catch(e=>{console.error(e);process.exitCode=1});
