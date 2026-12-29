import { guarded, relational } from "@/lib/pursuit/runtime";
import { currentPilot } from "@/lib/auth/server";
import { NextResponse } from "next/server";
import { retrieve } from "@/lib/armory/retrieve";
import type { DocType } from "@/lib/armory/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/armory/search?q=…&k=6&docType=case-study */
export async function GET(req: Request) {
  const pilot = await currentPilot();
  if (!pilot) return Response.json({ error: "Sign in required" }, { status: 401 });
  if (relational()) return guarded(pilot, async store => {
    const params = new URL(req.url).searchParams;
    const hits = await store.evidence(params.get("pursuitId") ?? "", params.get("q") ?? "");
    return Response.json({ ok: true, hits });
  });
  if (!pilot.admin) return Response.json({ error: "Admin required" }, { status: 403 });
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q");
  const k = Number(searchParams.get("k") ?? 6);
  const docType = searchParams.get("docType") as DocType | null;
  if (!q) {
    return NextResponse.json({ ok: false, error: "missing q" }, { status: 400 });
  }
  try {
    const hits = await retrieve(q, { k, docType: docType ?? undefined });
    return NextResponse.json({ ok: true, hits });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
