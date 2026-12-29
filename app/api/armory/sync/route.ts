import { denied, relational } from "@/lib/pursuit/runtime";
import { currentPilot } from "@/lib/auth/server";
import { NextResponse } from "next/server";
import { syncArmory } from "@/lib/armory/sync";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * POST /api/armory/sync
 * Runs a full SharePoint → Upstash Vector sync. Intended for manual invocation
 * and (stretch) a Vercel Cron trigger.
 */
export async function POST() {
  const pilot = await currentPilot();
  if (!pilot) return Response.json({ error: "Sign in required" }, { status: 401 });
  if (relational()) return denied();
  if (!pilot.admin) return Response.json({ error: "Admin required" }, { status: 403 });
  try {
    const result = await syncArmory({ kind: "sharepoint" });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[armory/sync] failed", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
