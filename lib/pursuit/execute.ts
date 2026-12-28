import { z } from "zod";
import { generateStage } from "../engines/orchestrate";
import type { repository } from "./runtime";

const request = z.strictObject({
  kind: z.enum(["start", "step"]),
  version: z.string().regex(/^[a-f0-9]{64}$/),
});

// Start is a short version-checked write. Each subsequent POST can generate
// exactly one missing stage. Never retry an ambiguous, potentially billed POST.
export async function execute(store: ReturnType<typeof repository>, id: string,
  command: unknown, signal: AbortSignal, generate = generateStage) {
  const { kind, version } = request.parse(command);
  signal.throwIfAborted();
  if (kind === "start") {
    const { runId } = await store.beginRun(id, "execute", version);
    const state = await store.current(id);
    if (state.runId !== runId) throw Error("Superseded");
    return state;
  }
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(240_000)]);
  return store.advance(id, version, async (pursuit, engine, saved) => {
    deadline.throwIfAborted();
    const prior = saved as Parameters<typeof generateStage>[2];
    const output = await generate(pursuit, engine, prior, deadline);
    deadline.throwIfAborted();
    return output;
  });
}
