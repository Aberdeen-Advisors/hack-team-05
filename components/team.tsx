"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Roster = {
  members: { role: string; subject: string }[];
  assignments: { section_key: string; subject: string; due_at: string }[];
  comments: { id: string; body: string; author: string }[];
};

export function Team({ id, role }: { id: string; role: string }) {
  const router = useRouter();
  const [team, setTeam] = useState<Roster>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("reviewer");
  const url = `/api/pursuit/${id}/team`;

  async function update(command?: { kind: string; [key: string]: unknown }) {
    setBusy(true);
    setMessage("");
    try {
      if (command) {
        const run = command.kind === "execute";
        const res = await fetch(run ? `/api/analyze/${id}/stream` : url, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        });
        if (!res.ok) throw Error();
        if (run) return window.location.reload();
        router.refresh();
      }
      const roster = await fetch(url, { cache: "no-store" });
      if (!roster.ok) throw Error();
      setTeam(await roster.json());
    } catch {
      setTeam(undefined);
      setMessage("Unable to complete this request. Check your access and refresh.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="rounded-lg border p-4 text-sm" onToggle={event => {
    if (event.currentTarget.open) void update();
  }}>
    <summary className="cursor-pointer font-semibold">Pursuit team and analysis · {role}</summary>
    <p role="status">{busy ? "Working…" : message}</p>
    {team && <fieldset disabled={busy} className="mt-3 grid gap-3 break-words [&_button]:underline [&_input]:border [&_input]:p-1">
      <ul>{team.members.map(m => <li key={m.subject}>{m.role} · {m.subject}</li>)}</ul>
      <ul>{team.assignments.map(a => <li key={a.subject+a.section_key}>
        {a.section_key} · {a.subject} · due {new Date(a.due_at).toLocaleString()}{" "}
        {role === "owner" && <button onClick={() => void update({
          kind: "unassign", target: a.subject, section: a.section_key,
        })}>Withdraw assignment</button>}
      </li>)}</ul>
      {role === "owner" && <>
        <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const target = data.get("target");
          if (["remove","transfer"].includes(kind) && !confirm("Confirm " + kind + " for " + target + "?")) return;
          void update(kind === "assign" ? { kind, target, section: data.get("section"),
            due: new Date(String(data.get("due"))).toISOString() } : { kind, target });
        }}>
          <select aria-label="Team action" value={kind} onChange={e => setKind(e.target.value)}>
            <option value="reviewer">Invite or change to reviewer</option>
            <option value="contributor">Invite or change to contributor</option>
            <option value="assign">Assign work</option>
            <option value="transfer">Transfer ownership</option>
            <option value="remove">Remove member</option>
          </select>
          <input required name="target" aria-label="Pilot identity" placeholder="Tenant ID:object ID" />
          {kind === "assign" && <>
            <select name="section" aria-label="Section">
              {["understand","strategize","match","design","create"].map(s => <option key={s}>{s}</option>)}
            </select>
            <input required name="due" aria-label="Due date and time" type="datetime-local" />
          </>}
          <button>Apply</button>
        </form>
        <button className="justify-self-start" onClick={() => {
          if (confirm("Start new analysis without Armory retrieval? The previous run will be retained.")) {
            void update({ kind: "execute" });
          }
        }}>Start new analysis</button>
      </>}
      <ul>{team.comments.map(c => <li key={c.id}>{c.author} · {c.body}</li>)}</ul>
      <form className="flex gap-2" onSubmit={event => {
        event.preventDefault();
        const body = new FormData(event.currentTarget).get("body");
        void update({ kind: "comment", body });
      }}>
        <input required maxLength={4000} name="body" aria-label="Comment" className="grow" />
        <button>Add comment</button>
      </form>
    </fieldset>}
  </details>;
}
