import {wavePilot} from "@/lib/pursuit/wave2";
import { localJobsEnabled } from "@/lib/pursuit/local-queue";
import { relational, repository } from "@/lib/pursuit/runtime";
import { LocalDesk } from "@/components/local-desk";
import { Team } from "@/components/team";
import { requirePilot } from "@/lib/auth/server";
import { SiteHeader } from "@/components/site-header";
import { Workspace } from "@/components/workspace";
import { loadPursuit } from "@/lib/pursuit/store";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const pilot = await requirePilot();
  const { id } = await params;
  const shared = relational();
  const workspace = shared ? await Promise.resolve().then(() => repository(pilot).workspace(id)).catch(() => null) : null;
  const pursuit = shared ? workspace?.pursuit : await loadPursuit(id, pilot.owner);
  if (!pursuit) notFound();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader name={pilot.displayName} />
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-6 py-8">
        {workspace && (localJobsEnabled() || wavePilot(id,pilot.owner))?<LocalDesk preview={wavePilot(id,pilot.owner)} pursuit={pursuit} access={workspace.access}/>:<>
          {workspace && <Team id={id} role={workspace.access.role} />}
          <Workspace pursuit={pursuit} access={workspace?.access} />
        </>}
      </main>
    </div>
  );
}
