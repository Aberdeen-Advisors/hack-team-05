import { z } from "zod";
import { disposition, downloadName, exportDraft } from "../export/download";
import type { Results } from "../export/claims";
import type { repository } from "./runtime";

const selection = z.strictObject({
  pursuitId: z.uuid(), version: z.string().regex(/^[a-f0-9]{64}$/),
  mode: z.enum(["internal", "client"]),
  maskBuyer: z.boolean().optional(),
  aliases: z.string().max(1000).optional(),
});

export async function download(store: ReturnType<typeof repository>, req: Request,
  format: "docx" | "pptx", render: (input: { opportunityName?: string; results: Results }) => Promise<Buffer>) {
  const { pursuitId, version, mode, maskBuyer, aliases } = selection.parse(await req.json());
  const draft = await store.draft(pursuitId, version, mode);
  // Presentation choices never supply content or change the caller's draft authority.
  const prepared = exportDraft(draft, draft.results as Results, maskBuyer, aliases);
  if (!prepared) throw Error("Missing buyer name");
  const file = await render(prepared);
  const filename = mode + "-draft-" + downloadName(prepared.opportunityName, format);
  // A transfer, edit or revocation during rendering invalidates the authorization.
  await store.draft(pursuitId, version, mode, format);
  const mime = format === "docx" ? "wordprocessingml.document" : "presentationml.presentation";
  return new Response(new Uint8Array(file), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument." + mime,
    "Content-Disposition": disposition(filename),
  } });
}
