import type { EngineName } from "@/lib/engines/run";
import { useState } from "react";
import { reconcileCost, CONTEXT_LIMIT, type StageStats } from "@/lib/engines/metrics";

type Stage = { status: string; stats?: StageStats };
const n = (v: number) => v.toLocaleString("en-US");
const usd = (v: number) => v > 0 && v < 0.001 ? "<$0.001" : "$" + v.toFixed(3);
const time = (ms: number) => ms < 60000 ? (ms / 1000).toFixed(1) + "s" :
  Math.floor(ms / 60000) + "m " + Math.floor(ms / 1000 % 60) + "s";

export function RunDetails({ stages, length, matches, gaps }: {
  stages: Record<EngineName, Stage>;
  length: number;
  matches?: number;
  gaps?: number;
}) {
  const rows = Object.entries(stages);
  const done = rows.filter(([, stage]) => stage.status === "done").length;
  const measured = rows.flatMap(([, stage]) => stage.stats ? [stage.stats] : []);
  const complete = measured.length === rows.length && done === rows.length;
  const total = complete && measured.every(s => s.cost != null)
    ? measured.reduce((sum, s) => sum + (s.cost ?? 0), 0) : null;
  const [receipt, setReceipt] = useState("");
  const ledger = reconcileCost(total, receipt);
  const resumed = measured.some(s => s.resumed);
  // Wall-clock span avoids counting parallel engines twice.
  const span = complete ? Math.max(...measured.map(s => s.started + s.elapsedMs)) -
    Math.min(...measured.map(s => s.started)) : null;
  return (
    <>
      {length > CONTEXT_LIMIT && (
        <p role="alert" className="rounded-md border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-950">
          <strong>Partial analysis.</strong> The source contains {n(length)} characters. The model received selected sections within a {n(CONTEXT_LIMIT)}-character limit. Check the original for omitted requirements before exporting.
        </p>
      )}
      <details className="rounded-lg border border-border bg-white text-sm text-aberdeen-blue">
        <summary className="cursor-pointer px-4 py-3 font-medium">
          Run details <span className="ml-2 text-xs font-normal text-onyx">
            {done}/{rows.length} stages complete{span !== null && " · " + time(span) + " elapsed"}
            {ledger ? " · $" + ledger.billed.toFixed(4) + " Gateway (entered)" :
              total !== null && " · " + usd(total) + " estimated for saved stages only"}
            {resumed && !ledger && " · Resumed, check Gateway"}
            {matches !== undefined && " · " + matches + " matches · " + (gaps ?? 0) + " gaps"}
          </span>
        </summary>
        <div className="overflow-x-auto border-t px-4 py-3">
          <table className="w-full text-left text-xs tabular-nums whitespace-nowrap">
            <thead><tr>{["Stage","Model","Skill","Time","Input","Cache read","Cache write","Output","Retries","Est. USD"].map(h =>
              <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody>{rows.map(([key, { stats: s, status }]) => (
              <tr key={key} className="border-t text-onyx">
                <th className="py-2 pr-4 font-medium capitalize">{key}</th>
                {s ? [s.model.replace(/^anthropic\//, ""), s.method, time(s.elapsedMs),
                  ...[s.input,s.read,s.written,s.output].map(v => s.missing ? "—" : n(v)),
                  s.retries, s.cost == null ? "—" : usd(s.cost)].map((value,i) =>
                  <td className="pr-4" key={i}>{value}</td>) :
                  <td colSpan={9}>{status === "done" ? "No recorded usage" : status}</td>}
              </tr>
            ))}</tbody>
          </table>
          <p className="mt-3 max-w-3xl text-xs text-onyx/80">
            Latest run of each stage, including automatic output retries. Elapsed time includes pauses between stages.
            Estimates exclude interrupted attempts, embeddings, infrastructure and earlier runs.
            {resumed && " This run resumed. A canceled call may still be billed."}
            {" "}Check Gateway before using any remaining budget. A dash means unavailable.
          </p>
          <label className="mt-3 block text-xs">
            Gateway total for this pursuit in USD, including canceled calls and embeddings (manual, unsaved)
            <input type="text" inputMode="decimal" value={receipt} placeholder="0.0000"
              className="ml-2 w-28 rounded border p-1" onChange={e => setReceipt(e.target.value)} />
          </label>
          <output className="text-xs">
            {receipt && !ledger && "Enter a nonnegative dollar amount."}
            {ledger && ledger.difference !== null && "Difference from saved stages in USD " + ledger.difference.toFixed(4)}
          </output>
        </div>
      </details>
    </>
  );
}