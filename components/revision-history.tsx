"use client";

import { useState } from "react";
import type { EngineName } from "@/lib/engines/run";

type Content = Record<string, unknown>;
type Revision = {
  revision: number;
  accepted: boolean;
  kind: string;
  author: string | null;
  recorded_at: string;
  content: Content;
};

const display = (value: unknown) => typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? "Absent";

export function RevisionHistory({ id, engine, canEdit, onApply }: {
  id: string;
  engine: EngineName;
  canEdit: boolean;
  onApply: (revision: number, content: Content) => void;
}) {
  const url = `/api/pursuit/${id}/history?engine=${engine}`;
  const [history, setHistory] = useState<Revision[]>([]);
  const [head, setHead] = useState<number>();
  const [selected, setSelected] = useState<number>();
  const [fields, setFields] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const current = head === 0 ? { revision: 0, content: {} as Content } : history.find(r => r.revision === head);
  const source = history.find(r => r.revision === selected);
  const keys = current && source ? Array.from(new Set([...Object.keys(current.content),
    ...Object.keys(source.content)])).filter(key =>
      JSON.stringify(current.content[key]) !== JSON.stringify(source.content[key])) : [];

  async function load() {
    setBusy(true);
    setHistory([]);
    setFields([]);
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw Error();
      const data: { currentRevision: number; history: Revision[] } = await response.json();
      setHistory(data.history);
      setHead(data.currentRevision ?? 0);
      setSelected(data.history.find(r => r.revision !== data.currentRevision)?.revision);
      setNotice(!data.currentRevision && data.history.length ? "This run has no saved section. Select a revision to restore." :
        data.history.length < 2 ? "No earlier revision to compare." : "");
    } catch {
      setNotice("History unavailable.");
    } finally {
      setBusy(false);
    }
  }

  async function apply(action: "restore" | "merge") {
    if (!source || !current || !canEdit) return;
    if (action === "restore" && !confirm("Restore the selected section as a new revision?")) return;
    const result = { ...current.content };
    for (const key of fields) {
      if (Object.hasOwn(source.content, key)) result[key] = source.content[key];
      else delete result[key];
    }
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, engine, sourceRevision: source.revision,
          baseRevision: current.revision, result: action === "merge" ? result : undefined }),
      });
      if (response.status === 409) {
        await load();
        setNotice("Another revision was saved. Compare again before applying.");
        return;
      }
      if (!response.ok) throw Error();
      const { revision } = await response.json();
      onApply(revision, action === "restore" ? source.content : result);
      setHistory([]);
      setNotice("Saved revision " + revision + ".");
    } catch {
      setNotice("Unable to apply this revision. Refresh history and check your permissions.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="rounded-lg border p-4 text-sm" onToggle={event => {
    if (event.currentTarget.open) void load();
  }}>
    <summary className="cursor-pointer font-semibold">Revision history</summary>
    <button className="my-2 underline" disabled={busy} onClick={load}>Refresh history</button>
    <p role="status">{busy ? "Working…" : notice}</p>
    {current && source && <fieldset disabled={busy} className="grid gap-3">
      <p>Finish editing to merge or restore a section you can edit. Unchecked fields keep their saved values.</p>
      <label>Compare revision {head} with{" "}
        <select className="max-w-full" value={selected} onChange={event => {
          setSelected(Number(event.target.value));
          setFields([]);
        }}>
          {history.filter(r => r !== current).map(r => <option key={r.revision} value={r.revision}>
            {r.revision} · {r.kind} {r.accepted ? "" : "(conflict)"} · {r.author ?? "Unknown"} · {new Date(r.recorded_at).toLocaleString()}
          </option>)}
        </select>
      </label>
      {!keys.length && <p>No content differences.</p>}
      {keys.map(key => <div key={key}>
        <strong>{key}</strong>
        <div className="grid gap-2 md:grid-cols-2">
          <div>Saved revision {head}<pre className="whitespace-pre-wrap break-all bg-slate-50 p-2">{display(current.content[key])}</pre></div>
          <div>Selected revision {selected}<pre className="whitespace-pre-wrap break-all bg-blue-50 p-2">{display(source.content[key])}</pre></div>
        </div>
        {canEdit && head !== 0 && <label><input type="checkbox" checked={fields.includes(key)}
          onChange={event => setFields(event.target.checked ? [...fields,key] : fields.filter(k => k !== key))} /> Use selected {key}</label>}
      </div>)}
      {canEdit && <div className="flex gap-4">
        {head !== 0 && <button className="underline disabled:opacity-50" disabled={!fields.length} onClick={() => apply("merge")}>Save merge</button>}
        <button className="underline" onClick={() => apply("restore")}>Restore selected revision</button>
      </div>}
    </fieldset>}
  </details>;
}
