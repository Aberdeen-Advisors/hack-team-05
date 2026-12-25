import { OversizedPursuit } from "@/lib/pursuit/record";
import { denied, relational, repository } from "@/lib/pursuit/runtime";
import { currentPilot } from "@/lib/auth/server";
import { NextResponse } from "next/server";
import { parseRfp } from "@/lib/rfp/parse";
import {
  newPursuitId,
  savePursuit,
  type PursuitRecord,
} from "@/lib/pursuit/store";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * POST /api/analyze
 * Accepts multipart form: file (RFP), opportunityName?, clientName?
 * Parses the RFP, persists a pursuit record to /tmp, returns { pursuitId }.
 * The workspace page then opens an SSE stream at /api/analyze/[id]/stream to run the 5 engines.
 */
export async function POST(req: Request) {
  const pilot = await currentPilot();
  if (!pilot) return Response.json({ error: "Sign in required" }, { status: 401 });
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "missing file field" },
        { status: 400 },
      );
    }
    const opportunityName = (form.get("opportunityName") as string) || undefined;
    const clientName = (form.get("clientName") as string) || undefined;

    const buffer = Buffer.from(await file.arrayBuffer());
    const rfp = await parseRfp(buffer, file.name);

    const record: PursuitRecord = {
      id: newPursuitId(),
      createdAt: new Date().toISOString(),
      opportunityName,
      clientName,
      rfp,
    };
    if (relational()) {
      try { await repository(pilot).savePursuit(record); }
      catch { return denied(); }
    } else {
      await savePursuit(record, pilot.owner);
    }

    return NextResponse.json({
      pursuitId: record.id,
      charCount: rfp.charCount,
      jurisdiction: rfp.jurisdiction,
    });
  } catch (err) {
    if (err instanceof OversizedPursuit) {
      return NextResponse.json({ error: "The extracted text exceeds storage capacity. Upload a shorter document and check omitted sections separately." }, { status: 413 });
    }
    console.error("[analyze] upload failed");
    const raw = err instanceof Error ? err.message : String(err);
    // Surface a user-actionable message for known transient backend failures.
    const isUpstashOutage =
      /unavailable|vector store backend/i.test(raw) ||
      /ETIMEDOUT|ECONNRESET|ENOTFOUND/i.test(raw);
    const message = isUpstashOutage
      ? "Our vector store (Upstash) is temporarily unavailable. Please try uploading again in a minute."
      : "Unable to process this file. Check the file type and try again.";
    return NextResponse.json(
      { error: message, transient: isUpstashOutage },
      { status: isUpstashOutage ? 503 : 500 },
    );
  }
}
