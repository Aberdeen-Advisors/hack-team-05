import { previewConnection } from "./preview-tls";
import { Pool } from "pg";
import type { Pilot } from "../auth/policy";
import { namespace } from "./namespace";
import { postgresForPilot } from "./postgres";

let pool: Pool | undefined;
export const relational = () => process.env.PURSUIT_DATABASE_URL !== undefined || process.env.PURSUIT_NAMESPACE !== undefined;

export function repository(pilot: Pilot) {
  const url = process.env.PURSUIT_DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//.test(url)) throw Error("Database unavailable");
  const target = namespace(process.env.PURSUIT_NAMESPACE, process.env.VERCEL_ENV);
  const connection = target === "preview" ? previewConnection(url) : { connectionString: url };
  pool ??= new Pool({ ...connection, max: 5, connectionTimeoutMillis: 5000 });
  return postgresForPilot(pool, pilot, target);
}

type Store = ReturnType<typeof repository>;
export function denied() {
  return Response.json({ error: "Unavailable" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export async function guarded(pilot: Pilot, handler: (store: Store) => Promise<Response>) {
  try {
    const response = await handler(repository(pilot));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return denied();
  }
}

export async function replay(store: Store, id: string) {
  const { version } = await store.current(id);
  const remaining = ["understand", "strategize", "match", "design", "create"] as const;
  let index = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const state = await store.current(id);
        if (state.version !== version) return controller.close();
        while (index < remaining.length) {
          const engine = remaining[index++];
          const result = state.results[engine];
          if (result) {
            controller.enqueue(encode({ type: "engine.done", engine, result,
              revision: state.revisions[engine], stats: state.results.stats?.[engine] }));
            return;
          }
        }
        controller.enqueue(encode(state.results.runDone ? { type: "run.done" } :
          { type: "run.error", error: "Analysis is not complete." }));
        controller.close();
      } catch {
        controller.close();
      }
    },
  }, { highWaterMark: 0 });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
}

function encode(event: object) {
  return new TextEncoder().encode("data: " + JSON.stringify(event) + "\n\n");
}

export async function closeRepository() {
  await pool?.end();
  pool = undefined;
}
