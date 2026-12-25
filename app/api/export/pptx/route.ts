import { guarded, relational } from "@/lib/pursuit/runtime";
import { currentPilot } from "@/lib/auth/server";
import { download } from "@/lib/pursuit/download";
import { NextResponse } from "next/server";
import { buildDeck } from "@/lib/export/pptx";
import { readExport } from "@/lib/export/request";
import { disposition, downloadName } from "@/lib/export/download";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const pilot = await currentPilot();
  if (!pilot) return Response.json({ error: "Sign in required" }, { status: 401 });
  if (relational()) return guarded(pilot, store => download(store, req, "pptx", buildDeck));
  try {
    const draft = await readExport(req, pilot.owner);
    if (draft instanceof Response) return draft;
    const buffer = await buildDeck(draft);
    const filename = downloadName(draft.opportunityName, "pptx");
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": disposition(filename),
      },
    });
  } catch (err) {
    console.error("[export/pptx] failed", err);
    return NextResponse.json(
      { error: "Could not create the export." },
      { status: 500 },
    );
  }
}
