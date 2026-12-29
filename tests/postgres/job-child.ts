import { Pool } from "pg";
import { postgresForPilot } from "../../lib/pursuit/postgres";
import { jobs } from "../../lib/pursuit/jobs";
import { runWorker } from "../../scripts/pursuit-worker";
import { stageStats } from "../../lib/engines/metrics";

global.fetch = async () => { throw Error("Offline fixture"); };
process.once("message", async message => {
  const { port, password, owner, id, run, mode } = message as {
    port:number; password:string; owner:string; id:string; run:string; mode:string;
  };
  const db = new Pool({host:"127.0.0.1",database:"postgres",user:"fixture_app",port,password,
    max:1,connectionTimeoutMillis:3000,ssl:false});
  try {
    const store = postgresForPilot(db,{owner,admin:false,until:Date.now()+60000});
    if (mode === "leased" || mode === "sent") {
      const queue = jobs(store,id);
      const lease = await queue.claim(run);
      if (!lease) throw Error("Missing lease");
      if (mode === "sent") await queue.dispatch(lease);
      process.send!(lease);
      await new Promise(() => setInterval(() => {},1000));
    }
    const state = await runWorker(store,id,run,async (_p,engine,prior,_signal,model) => {
      if (engine === "design" && !prior.match) throw Error("Missing saved input");
      return { result:{engine}, stats:stageStats(model!,Date.now(),[]) };
    },new AbortController().signal);
    process.send!(state);
  } finally {
    await db.end();
    process.disconnect();
  }
});
