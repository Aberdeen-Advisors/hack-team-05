import { currentPilot } from "@/lib/auth/server";
import { guarded } from "@/lib/pursuit/runtime";
import { z } from "zod";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  const pilot = await currentPilot();
  if (!pilot) return Response.json({ error: "Sign in required" }, { status: 401 });
  const { id } = await params;
  return guarded(pilot, async store => Response.json(await store.team(id)));
}

export async function POST(req: Request, { params }: Context) {
  const pilot = await currentPilot();
  if (!pilot) return Response.json({ error: "Sign in required" }, { status: 401 });
  const { id } = await params;
  return guarded(pilot, async store => {
    const input = await req.json();
    if (input.kind === "comment") {
      const { body } = z.strictObject({ kind: z.literal("comment"), body: z.string() }).parse(input);
      await store.comment(id, body);
    } else {
      await store.manage(id, input);
    }
    return Response.json({ ok: true });
  });
}
