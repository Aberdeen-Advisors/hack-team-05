import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { jobs } from "../lib/pursuit/jobs";
import { localJobsEnabled } from "../lib/pursuit/local-queue";
import { repository, closeRepository } from "../lib/pursuit/runtime";
import { stageStats } from "../lib/engines/metrics";
import { opportunityBriefSchema, winStrategySchema, evidenceMapSchema,
  solutionBlueprintSchema, proposalDraftSchema } from "../lib/engines/schemas";
import { runWorker } from "./pursuit-worker";

global.fetch = async () => { throw Error("Offline rehearsal"); };

async function main() {
  if (!localJobsEnabled()) throw Error("Disabled");
  const id = z.uuid().parse(process.argv[2]);
  const owner = z.string().min(1).parse(process.env.PURSUIT_LOCAL_OWNER);
  const raw = JSON.parse(readFileSync(process.argv[3],"utf8"));
  // Redacted W1.2 snapshots omit strategy evidence. Replay with no claimed proof.
  for (const item of [...raw.strategize.winThemes,...raw.strategize.differentiators])
    item.evidence = [];
  const data = z.object({understand:opportunityBriefSchema,strategize:winStrategySchema,
    match:evidenceMapSchema,design:solutionBlueprintSchema,create:proposalDraftSchema})
    .parse(raw);
  const buyer = data.understand.clientDescriptor;
  const label = buyer.startsWith("Sonora Iced Tea Co.") ? "Synthetic Sonora" :
    buyer.startsWith("Cascadia Outdoor Brands") ? "Synthetic Cascadia" : null;
  if (!label) throw Error("Unrecognized fixture");
  const stop = new AbortController();
  process.once("SIGINT",()=>stop.abort());
  process.once("SIGTERM",()=>stop.abort());
  const until = Date.now()+3600000;
  const store = repository({owner,admin:false,until});
  const queue = jobs(store,id);
  while (!stop.signal.aborted && Date.now()<until) {
    const {run} = await queue.currentRun();
    if (run && ["queued","leased","running"].includes((await queue.status(run)).state)) {
      await runWorker(store,id,run,async (p,stage,_prior,signal,model)=>{
        if (p.opportunityName !== label) throw Error("Fixture mismatch");
        await sleep(500,undefined,{signal});
        return {result:data[stage],stats:stageStats(model!,Date.now(),[])};
      },stop.signal);
    }
    await sleep(750);
  }
}
main().catch(()=>{console.error("Local worker stopped. Check fixture, access and local setup.");process.exitCode=1;})
  .finally(closeRepository);
