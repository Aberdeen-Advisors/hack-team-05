import { currentPilot } from "@/lib/auth/server";
import { guarded } from "@/lib/pursuit/runtime";

type Context = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Context) {
  const pilot = await currentPilot();
  if (!pilot) return Response.json({ error: "Sign in required" }, { status: 401 });
  const { id } = await params;
  return guarded(pilot, async store => {
    const engine = new URL(req.url).searchParams.get("engine") ?? "";
    const history = await store.history(id, engine);
    const { revisions } = await store.current(id);
    return Response.json({ history, currentRevision: revisions[engine as keyof typeof revisions] ?? null });
  });
}

export async function POST(req: Request, { params }: Context) {
  const pilot = await currentPilot();
  if (!pilot) return Response.json({ error: "Sign in required" }, { status: 401 });
  const { id } = await params;
  return guarded(pilot, async store => {
    const saved = await store.edit(id, await req.json());
    return Response.json(saved, { status: saved.ok ? 200 : 409 });
  });
}
