"use client";

import { useState } from "react";
import type { Register,Change } from "../lib/intake/register";
import { checkIntake,identify,reviewedInput,stageInput,type Suggestion } from "../lib/intake/review";

export function ReviewIntake({data,links,onSuggestion,submit}:{data:Register;links?:Record<string,string[]>;onSuggestion:(item:Suggestion)=>void;
  submit:(change:Change)=>void}){
  const {pending,blockers,warnings,total}=checkIntake(data,links);
  const [checked,setChecked]=useState<string[]>([]);
  const [limit,setLimit]=useState(8);
  const find=(key:string)=>data.files.find(f=>f.digest===key)!;
  return <div className="rounded-lg border p-4 space-y-3">
    <div className="flex flex-wrap justify-between gap-2">
      <strong>Intake review</strong>
      <span>{total-pending.length} of {total} suggestions resolved</span>
    </div>
    <p>Check the original files for missed clauses, tables, exceptions and restrictions. Suggestions use English wording and numbering rules. Each suggestion requires a decision.</p>
    {pending.slice(0,limit).map(item=>{
      const f=find(item.source);
      return <article key={item.key} className="border-l-2 border-primary pl-3 space-y-1">
        <small>{f.name} · {f.edition} · {f.unit} {item.location} · {item.category} · {item.consequence}</small>
        <p className="break-words">{item.quote}</p>
        <button type="button" className="underline mr-4" onClick={()=>onSuggestion(item)}>Review passage</button>
        <button type="button" className="underline" onClick={()=>{
          const reason=window.prompt("Why should this passage be excluded?");
          if(reason?.trim()) submit({type:"exclude",key:item.key,reason});
        }}>Exclude with reason</button>
      </article>;
    })}
    {pending.length>limit && <button type="button" className="underline" onClick={()=>setLimit(limit+8)}>Show more</button>}
    {!!data.exclusions.length && <details><summary>Excluded passages ({data.exclusions.length})</summary>
      {data.exclusions.map(e=>{
        const f=find(e.key.split("/")[0]);
        return <p key={e.key}>{f.name} · {identify(f).find(c=>c.key===e.key)?.quote} · {e.reason}{" "}
          <button type="button" className="underline" onClick={()=>submit({type:"restore",key:e.key})}>Restore</button></p>;
      })}</details>}
    {!!warnings.length && <details><summary>Follow-up items ({warnings.length} rows)</summary>
      <p>Missing assignments, destinations and proof remain open for internal drafts.</p>
      {warnings.map(w=><p key={w}>{w}</p>)}</details>}
    {blockers.map(b=><p className="font-medium" key={b}>{b}</p>)}
    {data.approved ? <>
      <strong>Approved register · version {data.approved}</strong>
      <p>Editing buyer requirements reopens approval. Link a direct match in Evidence to update internal support without changing the approved register or generation inputs.</p>
      {["strategize","create"].map(stage=><details key={stage}><summary>{stage==="strategize"?"Strategy":"Proposal"} input</summary>
        <pre className="whitespace-pre-wrap break-words text-xs">{stageInput(reviewedInput(data),stage)}</pre></details>)}
    </> : !blockers.length && <>
      <p>Confirm you checked every source, including passages the scanner missed.</p>
      {data.files.map(f=><label className="block" key={f.digest}><input type="checkbox" checked={checked.includes(f.digest)}
        onChange={e=>setChecked(e.target.checked?[...checked,f.digest]:checked.filter(x=>x!==f.digest))}/> {f.name} · {f.edition} · {f.parts.length} {f.unit}(s) · {f.restrictions}</label>)}
      <button type="button" disabled={checked.length!==data.files.length} className="bg-primary text-primary-foreground p-2 rounded disabled:opacity-50"
        onClick={()=>submit({type:"approve",checked})}>Approve for local drafting</button>
    </>}
  </div>;
}
