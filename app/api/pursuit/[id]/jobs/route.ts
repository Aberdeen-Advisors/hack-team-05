import {wavePilot} from "@/lib/pursuit/wave2";
import { currentPilot } from "@/lib/auth/server";
import { control, localJobsEnabled } from "@/lib/pursuit/local-queue";
import { guarded, denied } from "@/lib/pursuit/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: Request, {params}: {params: Promise<{id:string}>}) {
  const pilot = await currentPilot();
  if (!pilot) return denied();
  const {id} = await params;
  if(!localJobsEnabled() && !wavePilot(id,pilot.owner))return denied();
  return guarded(pilot,async store => {
    if (req.method === "POST" && req.headers.get("content-type") !== "application/json") throw Error("Denied");
    return Response.json(await control(store,id,req.method === "POST" ? await req.json() : undefined));
  });
}
export { handle as GET, handle as POST };
