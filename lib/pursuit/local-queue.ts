import {exerciseControl} from "./exercise-control";
import { z } from "zod";
import { jobs } from "./jobs";
import type { postgresForPilot } from "./postgres";

// This adapter can only be enabled in a standalone disposable environment.
// It never uses Preview credentials or silently switches to another backend.
export function localJobsEnabled() {
  if (process.env.PURSUIT_LOCAL_JOBS !== "fixture") return false;
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.NODE_ENV === "production" ||
      (process.env.PURSUIT_NAMESPACE && process.env.PURSUIT_NAMESPACE !== "standalone") ||
      !/^postgres(?:ql)?:\/\/fixture_app:[^@/]+@127\.0\.0\.1:\d+\/postgres\?sslmode=disable$/.test(
        process.env.PURSUIT_DATABASE_URL ?? "")) throw Error("Disposable local database required");
  return true;
}

const version = z.string().regex(/^[a-f0-9]{64}$/);
const command = z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("start"),version,command:z.uuid()}),
  z.strictObject({kind:z.literal("approve"),version,run:z.uuid(),command:z.uuid()}),
  z.strictObject({kind:z.literal("cancel"),run:z.uuid()}),
]);

export async function control(store: ReturnType<typeof postgresForPilot>, id: string, body?: unknown) {
  if(store.previewExercise(id))return exerciseControl(store,id,body===undefined?undefined:command.parse(body));
  if (!localJobsEnabled()) throw Error("Disabled");
  const queue = jobs(store,id);
  if (body !== undefined) {
    const request = command.parse(body);
    if (request.kind === "start") await queue.start(request.command,request.version);
    if (request.kind === "approve") await queue.approve(request.run,request.version,request.command);
    if (request.kind === "cancel") await queue.cancel(request.run);
  }
  const head = await queue.currentRun();
  if (!head.run) return {...head,state:"idle",saved:0,attempts:[],unknown:0};
  const s = await queue.status(head.run);
  return {...head,version:["queued","leased","running","review","uncertain"].includes(s.state) ? s.version : head.version,state:s.state,
    intake:s.intake,saved:s.saved,unknown:s.unknown,billed:s.billed,estimated:s.estimated,
    attempts:s.attempts.map(a => ({stage:a.engine,status:a.outcome?.error ??
      (a.outcome ? "returned" : "unconfirmed"),model:a.detail.model,unknown:a.unknown}))};
}
