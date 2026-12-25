// node --import tsx scripts/check-reliability.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- replace the stage module before loading the real orchestrator */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { NoObjectGeneratedError } = require('ai');
const { parseRfp } = require('../lib/rfp/parse.ts');
const { evidenceMapSchema } = require('../lib/engines/schemas.ts');
const empty = { matches: [], gaps: ['Specialty grocery experience'] };
const calls = [];
let failures = 0;
let matches = empty;
const engines = {};
for (const stage of ['Understand', 'Strategize', 'Match', 'Design', 'Create']) {
  engines['run' + stage] = async () => {
    calls.push(stage);
    if (stage === 'Strategize') await new Promise(resolve => setTimeout(resolve, 15));
    if (stage === 'Match' && failures-- > 0) {
      throw new NoObjectGeneratedError({ message: 'Mock validation failure', finishReason:'stop' });
    }
    return { sources: [], stream: {
      partialObjectStream: [], object: Promise.resolve(stage === 'Match' ? matches : {}),
      usage: Promise.resolve({inputTokens:100,outputTokens:15,inputTokenDetails:{cacheReadTokens:40, cacheWriteTokens:0}})
    }};
  };
}
const key = require.resolve('../lib/engines/run.ts');
require.cache[key] = { loaded: true, exports: engines };
const { orchestrate } = require('../lib/engines/orchestrate.ts');
async function check() {
  const file = 'wayfarer-market-rfp.pdf';
  const rfp = await parseRfp(fs.readFileSync('reference/mock-rfps/' + file),file);
  assert.match(rfp.fullText, /Wayfarer/i);
  const pursuit = {id:'fixture',rfp};
  assert.deepEqual(evidenceMapSchema.parse(empty), empty);
  const events = [];
  const send = e => events.push(e);
  const first = await orchestrate(pursuit,send);
  const stats = events.filter(e=>e.type==='engine.sources').map(e=>e.stats);
  assert.equal(stats.length,5);
  assert.equal(stats[0].read,40);
  assert.equal(stats[0].output,15);
  assert.equal(stats[0].method,'0.4.0');
  assert.deepEqual(first.match, empty);
  assert.equal(events.at(-1).type, 'run.done');
  assert.deepEqual(calls, ['Understand','Strategize','Match','Design','Create']);
  console.log('Wayfarer PDF parsed. Empty evidence reached Create with simulated stages.');
  calls.length = events.length = 0;
  failures = 2;
  await assert.rejects(orchestrate(pursuit,send));
  assert.equal(calls.filter(c=>c==='Match').length,2);
  assert.equal(events.find(e=>e.type==='engine.error').stats.retries,1);
  const resume = Object.fromEntries(events.filter(e=>e.type==='engine.done').map(e=>[e.engine,e.result]));
  assert.deepEqual(Object.keys(resume),['understand','strategize']);
  calls.length = 0;
  await orchestrate(pursuit,send,resume);
  assert.deepEqual(calls,['Match','Design','Create']);
  console.log('Retry cap, parallel completion and resume passed.');
  failures = 1;
  events.length=0;
  await orchestrate(pursuit,send,resume);
  assert.equal(events.find(e=>e.type==='engine.sources').stats.retries,1);
  matches = { ...empty, matches:[5,3,1,2,4].map(rank=>({ rank })) };
  events.length=0;
  const result = await orchestrate(pursuit,send);
  const cached = events.find(e=>e.type==='engine.done' && e.engine==='match').result;
  assert.deepEqual(result.match.matches.map(m=>m.rank),[1,2,3,4]);
  assert.deepEqual(cached,result.match,'Cached and downstream rankings must agree');
}
async function replay() {
  const records = new Map();
  const vector = require.resolve('@upstash/vector');
  require.cache[vector] = {loaded:true,exports:{Index: class {
    async fetch(ids){return ids.map(id=>records.get(id))}
    async upsert(rows){for(const row of rows) records.set(row.id,row)}
  }}};
  process.env.UPSTASH_VECTOR_REST_URL='https://example.invalid';
  process.env.UPSTASH_VECTOR_REST_TOKEN='test-only';
  const auth = require.resolve('../lib/auth/server.ts');
  require.cache[auth]={loaded:true,exports:{currentPilot:async()=>({owner:'synthetic'})}};
  const store = require('../lib/pursuit/store.ts');
  const { GET } = require('../app/api/analyze/[id]/stream/route.ts');
  const id='synthetic-case';
  await store.savePursuit({id,rfp:{fullText:'test '.repeat(16000)}},'synthetic');
  assert.equal(await store.loadPursuit(id,'other'),null);
  assert.equal((await store.loadPursuit(id,'synthetic')).rfp.fullText.length,80000);
  const stream = async()=> (await (await GET(new Request('https://example.invalid'),{params:Promise.resolve({id})})).text())
    .split('\n').filter(line=>line.startsWith('data: ')).map(line=>JSON.parse(line.slice(6)));
  matches=empty;
  failures=2;
  assert.equal((await stream()).at(-1).type,'run.error');
  assert.equal((await store.loadCachedResults(id)).leaseUntil,0);
  calls.length=0;
  assert.equal((await stream()).at(-1).type,'run.done');
  assert.deepEqual(calls,['Match','Design','Create']);
  calls.length=0;
  const replayed=await stream();
  assert.equal(replayed.filter(e=>e.type==='engine.sources' && e.stats).length,5);
  assert.equal(calls.length,0);
  console.log('Stream retry, access checks, lease release, usage replay and cached refresh passed.');
}
check().then(replay).catch(e=>{console.error(e);process.exitCode=1});
