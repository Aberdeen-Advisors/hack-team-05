import { loadPursuit } from "@/lib/pursuit/store";
import { exportDraft } from "./download";

export async function readExport(req: Request, owner: string) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.pursuitId !== "string" || !body.results || typeof body.results !== "object" || Array.isArray(body.results) ||
      (body.maskBuyer !== undefined && typeof body.maskBuyer !== "boolean") ||
      (body.aliases !== undefined && (typeof body.aliases !== "string" || body.aliases.length > 1000))) {
    return Response.json({ error: "Invalid export settings" }, { status: 400 });
  }
  const pursuit = await loadPursuit(body.pursuitId, owner);
  if (!pursuit) return Response.json({ error: "Pursuit unavailable" }, { status: 404 });
  const draft = exportDraft(pursuit, body.results, body.maskBuyer, body.aliases);
  if (!draft) return Response.json({ error: "Enter the buyer name to mask" }, { status: 400 });
  return draft;
}
