import { randomUUID } from "node:crypto";
import { orchestrate, type EngineEvent } from "../engines/orchestrate";
import type { PursuitRecord } from "./store";
import type { repository } from "./runtime";

type Runner = (record: PursuitRecord, emit: (event: EngineEvent) => Promise<void>) => Promise<unknown>;

// Explicit owner request only. GET replay is side-effect free.
export async function execute(store: ReturnType<typeof repository>, id: string, run: Runner = orchestrate) {
  const pursuit = await store.loadPursuit(id);
  if (!pursuit) throw Error("Denied");
  const attempt = await store.beginRun(id, "execute");
  const pending = new Map<string, object>();
  await run(pursuit, async event => {
    if (event.type === "engine.delta") return;
    await store.checkRun(id, attempt.runId);
    if (event.type === "engine.done" && event.result && typeof event.result === "object") {
      pending.set(event.engine, event.result);
    }
    if (event.type === "engine.sources") {
      const result = pending.get(event.engine);
      if (!result) throw Error("Missing result");
      await store.saveStage(id, { ...attempt, baseRevision: 0, engine: event.engine, commandId: randomUUID(),
        result, sources: [], stats: event.stats });
      pending.delete(event.engine);
    }
  });
}
