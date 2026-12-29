"use client";

import {useState} from "react";
import type {Register} from "../lib/intake/register";
import type {Choice,Results} from "../lib/synthetic/search";

const action="rounded bg-primary text-primary-foreground px-3 py-2 disabled:opacity-50";
const field="block w-full rounded border bg-background p-2";
export function SyntheticSearch({id,data,onLinks}:{id:string;data:Register;onLinks?:(links:Results["links"])=>void}){
  const [view,setView]=useState<Results>();
  const [focus,setFocus]=useState("");
  const [opened,setOpened]=useState<{key:string;text:string;fingerprint:string}>();
  const [manual,setManual]=useState("");
  const [reason,setReason]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const url="/api/pursuit/"+id+"/evidence";
  const row=view?.needs.find(n=>n.id===focus)??view?.needs[0];
  const requirement=data.rows.find(r=>r.id===row?.id);
  const selected=view?.sources.find(s=>s.key===opened?.key);
  function clear(){setOpened(undefined);setReason("");setManual("");}
  async function request(choice?:Choice,source?:string){
    setError("");setBusy(true);
    try{
      const query=source?"?"+new URLSearchParams({register:String(data.version),requirement:row!.id,source}):"";
      const res=await fetch(url+query,choice?{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify(choice)}:{cache:"no-store"});
      const result=await res.json();
      if(!res.ok) throw Error(result.error);
      clear();
      if(source){
        if(result.key!==source) throw Error("Source unavailable");
        setOpened(result);
      }else{
        if(result.register!==data.approved) throw Error("Reopen the current register.");
        setView(result);onLinks?.(result.links);
      }
    }catch(e){
      clear();setView(undefined);onLinks?.({});setError(e instanceof Error?e.message:"Unable to verify source.");
    }finally{setBusy(false);}
  }
  function decide(kind:Choice["action"]){
    if(!view || !row || !selected) return;
    if(kind==="withdraw" && !confirm("Withdraw this synthetic document across this rehearsal pursuit? Its selections will become unavailable.")) return;
    void request({register:view.register,sequence:view.sequence,requirement:row.id,action:kind,
      source:selected.key,reason,...(kind==="link"?{fingerprint:opened?.fingerprint}:{})});
  }
  return <fieldset disabled={busy} className="rounded-lg border p-4 space-y-3 min-w-0">
    <div className="flex flex-wrap justify-between gap-2 items-center">
      <h3 className="font-semibold text-base">Evidence search · Synthetic library</h3>
      <button className={action} onClick={()=>request()}>{view?"Refresh evidence":"Search evidence"}</button>
    </div>
    {onLinks && <p>Link a direct match to record internal support. Keeping an example for review leaves the gap open.</p>}
    <p>Fictional examples for internal review only. Decisions do not enter proposals, exports or the Armory.</p>
    {error && <p role="alert">{error}</p>}
    {view && row && requirement && <>
      <details><summary>How matching works</summary>
        <p>Shared phrases contribute up to 30 points for the problem, 25 for scope, 15 for industry, 15 for scale, 10 for outcomes and 5 for recency. Scores rank examples within each group. They are not probabilities.</p>
        <p>Direct matches need both problem and scope alignment and an observed result. Targets and expanded terms can only support adjacent matches. Manual choices leave any direct evidence gap open.</p>
      </details>
      <p>{view.needs.length} requirements · {view.needs.filter(n=>n.gap).length} without a direct match · {view.followups} of 2 follow-up searches</p>
      <div className="grid md:grid-cols-[1fr_2fr] gap-4">
        <div className="max-h-96 overflow-auto">
          {[...new Set(view.needs.map(n=>n.workstream))].map(stream=><div key={stream}>
            <strong>{stream}</strong>
            {view.needs.filter(n=>n.workstream===stream).map(n=><button key={n.id} aria-pressed={row.id===n.id}
              className="w-full p-2 text-left border-b aria-pressed:bg-muted block" onClick={()=>{clear();setFocus(n.id);}}>
              {n.id} · {view.links[n.id]?.length?"Linked":n.empty?"Gap":n.gap?"Adjacent only":"Direct match"}
            </button>)}
          </div>)}
        </div>
        <div className="space-y-3 min-w-0">
          <strong>{row.id} · {requirement.workstream} · {requirement.category}</strong>
          <blockquote className="border-l-2 pl-3 whitespace-pre-wrap">{requirement.quote}</blockquote>
          {view.links[row.id]?.length>0 && <p role="status" className="rounded-lg bg-teal-50 p-3 text-teal-900">
            Linked to {row.id} · {view.links[row.id].join(", ")}. Register approval and qualification are unchanged.</p>}
          {row.followup && <p>Expanded search for an uncovered mandatory requirement.</p>}
          {row.empty && <p className="rounded bg-muted p-3">No verified example remains for this requirement in the synthetic collection.</p>}
          {row.gap && !row.empty && <p>Adjacent examples provide context only. Direct support is missing.</p>}
          {row.decisions.map(d=><div key={d.claim} className="border-l-2 pl-3">
            {d.action==="unavailable"?<p>{d.claim} · Source unavailable. Revisit this decision.</p>:
              <><p>{d.claim} · {d.action} · {d.source} · {d.reason}</p><small>{d.verifier} · {d.time}</small></>}
          </div>)}
          {row.hits.map(hit=>{
            const source=view.sources.find(s=>s.key===hit.source)!;
            return <article key={source.key} className="rounded border p-3 space-y-2">
              <strong>{hit.kind==="direct"?"Direct":"Adjacent"} · {hit.total}/100 · {source.result==="target"?"Target only":"Observed in simulation"}</strong>
              <p>{source.filename} · {source.year}</p>
              {row.decisions.some(d=>d.action==="reject" && d.source===hit.source) && <p>Rejected by reviewer</p>}
              <p>{source.passage}</p>
              <p className="font-medium">{source.limitation}</p>
              <details><summary>Why this ranked here</summary>
                <p>{hit.reasons.join(" · ")}</p>
                <p>{Object.entries(hit.points).map(([k,v])=>k+" "+v).join(" · ")}</p>
              </details>
              <button className="underline" onClick={()=>request(undefined,source.key)}>Open {source.document} · v{source.version} · {source.locator}</button>
            </article>;
          })}
          <details><summary>Manually review another synthetic source</summary>
            <select className={field} aria-label="Manual source" value={manual} onChange={e=>setManual(e.target.value)}>
              <option value="">Choose a file</option>
              {view.sources.map(s=><option key={s.key} value={s.key}>{s.filename}</option>)}
            </select>
            <button disabled={!manual} className="underline" onClick={()=>request(undefined,manual)}>Open manual source</button>
          </details>
          {opened && selected && <section className="bg-muted rounded p-3 space-y-2">
            <strong>{selected.filename}</strong>
            <p>{selected.document} · v{selected.version} · {selected.chunk} · {selected.locator} · {selected.use}</p>
            <p className="whitespace-pre-wrap">{opened.text}</p>
            <p>{selected.result==="target"?"Target only. ":""}{selected.limitation}</p>
            <label>Decision rationale<input className={field} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
            <div className="flex gap-3 flex-wrap">
              {opened.fingerprint && row.hits.some(h=>h.source===selected.key && h.kind==="direct") &&
                <button className={action} disabled={!reason.trim() || view.links[row.id]?.includes(selected.key)}
                  onClick={()=>decide("link")}>Link to {row.id}</button>}
              <button className="underline" disabled={!reason.trim()} onClick={()=>decide(row.hits.some(h=>h.source===selected.key)?"select":"manual")}>{view.links[row.id]?.includes(selected.key)?"Unlink and keep for review":"Keep for review"}</button>
              <button className="underline" disabled={!reason.trim()} onClick={()=>decide("reject")}>Reject example</button>
              <button className="underline" disabled={!reason.trim()} onClick={()=>decide("withdraw")}>Simulate withdrawal</button>
            </div>
          </section>}
        </div>
      </div>
    </>}
  </fieldset>;
}
