import { setTimeout as sleep } from "node:timers/promises";
import { jobs, workOnce } from "../lib/pursuit/jobs";
import type { postgresForPilot } from "../lib/pursuit/postgres";

// Transport boundary. A trusted supervisor supplies a scoped store, never a
// browser-supplied actor. Stop on human decisions or ambiguous provider state.
export async function runWorker(store: ReturnType<typeof postgresForPilot>, id: string,
  run: string, generate: NonNullable<Parameters<typeof workOnce>[2]>, stop: AbortSignal) {
  const queue = jobs(store,id);
  while (!stop.aborted) {
    if (await workOnce(queue,run,generate)) continue;
    const current = await queue.status(run);
    if (!["queued","leased","running"].includes(current.state)) return current.state;
    await sleep(500);
  }
  return "drained";
}
