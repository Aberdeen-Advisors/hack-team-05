"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {answers,assess,checks,industries,missing,outcomes,roles,type Assessment,type Outcome} from "../lib/qualification/model";
import {blank,basis,type Submission} from "../lib/qualification/schema";

type Decision={revision:number;actor:string;recorded:string;input:number;intake:number;outcome:Outcome;
  assessment:Assessment;evaluation:ReturnType<typeof assess>};
type Log={role:string;input:number;intake:number;stale:boolean;history:Decision[]};
const action="rounded-lg bg-[#09375f] text-white px-4 py-3 font-medium disabled:opacity-50";
const box="space-y-3 min-w-0 rounded-xl border bg-white p-5";
const link="underline underline-offset-4 text-[#09375f]";
const control="w-full bg-white rounded border px-3 py-2 block mt-1 disabled:opacity-60";

function Summary({entry}:{entry:Decision}){
  const a=entry.assessment;
  return <div className="space-y-2 break-words">
    <p>{a.reason}</p>
    <p>Win driver · {a.win}</p><p>Biggest risk · {a.risk}</p>
    {entry.outcome==="Bid with conditions" && <p>Conditions · {a.condition} · {a.owner} · {a.due}</p>}
    {a.exception && <p>Exception rationale · {a.exception}</p>}
  </div>;
}

export function Qualification({id,overview,onEdit}:{id:string;overview:boolean;onEdit:()=>void}){
  const url="/api/pursuit/"+id+"/qualification";
  const [log,update]=useState<Log>();
  const [draft,set]=useState<Assessment>();
  const [choice,choose]=useState<Outcome>();
  const [step,jump]=useState(0);
  const [busy,wait]=useState(false);
  const [message,say]=useState("");
  const [compared,compare]=useState(false);
  const [conflict,block]=useState(false);
  const serial=useRef(0);
  const retry=useRef<Submission|null>(null);
  const load=useCallback(async (save?:Submission,keep=false)=>{
    const ticket=++serial.current;
    wait(true);
    try{
      const response=await fetch(url,save?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(save)}:{cache:"no-store"});
      const state=await response.json();
      if(ticket!==serial.current)return;
      if(response.status===404 || response.status===403 || response.status===401){
        update(undefined);set(undefined);retry.current=null;say("Qualification access unavailable. Reload the workspace.");return;
      }
      if(response.status===409){block(true);compare(false);say(state.error);return;}
      if(!response.ok){say(state.error||"Unable to save.");return;}
      const next:Log=state;
      update(next);retry.current=null;
      if(!keep || next.role!=="owner"){
        set(undefined);choose(undefined);block(false);
      }
      compare(keep);
      if(save){say("Saved revision "+(save.base+1)+".");window.dispatchEvent(new Event("qualification-saved"));}
      else say(keep?"Compare the saved history with your draft before continuing.":"");
    }catch{if(ticket===serial.current)say("Connection interrupted. Retry the same decision or reload its history.");}
    finally{if(ticket===serial.current)wait(false);}
  },[url]);
  useEffect(()=>{
    const refresh=()=>{void load();};
    const changed=()=>{if(draft){block(true);compare(false);say("Intake changed. Compare the latest basis before recording.");}else refresh();};
    window.addEventListener("intake-saved",changed);
    return ()=>window.removeEventListener("intake-saved",changed);
  },[draft,load]);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>void load());
    const invalidate=()=>{serial.current++;};
    return ()=>{cancelAnimationFrame(frame);invalidate();};
  },[load]);
  if(!log)return <p role="status">{message||"Checking qualification access…"}</p>;
  const top=log.history[0],owner=log.role==="owner",a=draft??top?.assessment??blank();
  const result=assess(a),pick=choice??(!draft && top?top.outcome:result.recommendation);
  const problem=missing(a,pick) || (a.ratings.some(r=>r.status!=="Open"&&!r.note.trim())?"Explain each confirmed or failed check.":"") ||
    (!basis.safeParse(a).success?"Check workstream names, field lengths and required decision details.":"");
  function edit(p:Partial<Assessment>){set({...a,...p});if(p.ratings||p.industry||p.scopes||p.exception!==undefined)choose(undefined);}
  function field(key:"reason"|"risk"|"win"|"owner"|"condition"|"due"|"exception",label:string){
    return <label className="block">{label}<input className={control} type={key==="due"?"date":"text"}
      value={a[key]} onChange={e=>edit({[key]:e.target.value})}/></label>;
  }
  function restore(r:Decision){
    if(draft && !confirm("Replace the open draft with this revision?"))return;
    set({...r.assessment,reason:""});choose(r.outcome);jump(2);
    say("Based on revision "+r.revision+". Record a new rationale to save another revision.");
    onEdit();
  }
  function submit(){
    if(!owner||busy||conflict||problem)return;
    if(pick==="No-bid" && !confirm("Pause the pursuit and cancel active local generation?"))return;
    if(pick==="Bid with conditions" && top?.outcome==="Bid" &&
      !confirm("Reopen conditions? This cancels any active local work past strategy approval."))return;
    const body={base:top?.revision??0,input:log!.input,intake:log!.intake,outcome:pick,assessment:a};
    const old=retry.current;
    const cmd={...body,command:old && JSON.stringify({...body,command:old.command})===JSON.stringify(old)?old.command:crypto.randomUUID()};
    retry.current=cmd;
    void load(cmd);
  }
  const history=<section className={box}><h3 className="font-semibold">Decision history · {log.history.length}</h3>
    {log.history.map(r=><details key={r.revision} className="border-t py-3">
      <summary className="cursor-pointer">Revision {r.revision} · {r.outcome} · {new Date(r.recorded).toLocaleString()}</summary>
      <div className="mt-3 space-y-2 break-words">
        <p>Recorded by {r.actor}</p><p>Input {r.input} · Register {r.intake} · Recommended {r.evaluation.recommendation}</p>
        <Summary entry={r}/><p>{r.assessment.industry} · {r.evaluation.fit}</p>
        {r.assessment.scopes.map(s=><p key={s.name}>{s.name} · {s.role} · {s.detail}</p>)}
        {r.assessment.ratings.map((rating,i)=><p key={i}>{checks[i][0]} · {rating.status} · {rating.note}</p>)}
        {owner && <button className={link} onClick={()=>restore(r)}>Use revision {r.revision} as draft</button>}
      </div></details>)}
  </section>;
  return <fieldset disabled={busy} className="min-w-0 text-sm space-y-4 text-[#09375f]">
    <div className="flex flex-wrap justify-between gap-3"><strong>Qualification · {log.role}</strong>
      <button className={link} onClick={()=>{if(!draft||confirm("Discard your draft and reload?"))void load();}}>Reload history</button></div>
    {message && <p role="status">{message}</p>}
    {conflict && <div className={box}><p>Your draft remains open. Saving is paused.</p>
      <button className={link} onClick={()=>void load(undefined,true)}>Load latest and keep draft</button>
      {compared && <button className={link} onClick={()=>{block(false);say("Review before saving the new revision.");edit({reason:""});}}>Rebase draft on latest revision</button>}
    </div>}
    {log.stale && <p className="bg-amber-50 p-3">Input changed. Reconfirm qualification before starting another run.</p>}
    {(overview||!owner) && <>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={box}><h2 className="text-lg font-semibold">Qualification at a glance</h2>
        {top?<><p>{top.evaluation.fit} · {top.assessment.industry}</p>
        {top.assessment.ratings.map((r,i)=><div key={i} className="flex justify-between gap-3 border-t pt-2"><span>{checks[i][0]}</span><strong>{r.status}</strong></div>)}</>:<p>No recorded decision. Start with eligibility and scope.</p>}</section>
        <section className="rounded-xl bg-[#09375f] text-white p-6 space-y-4 self-start">
          <p>{log.stale?"Previous decision":top?"Recorded decision":"Decision pending"}{draft?" · Unsaved draft":""}</p>
          {top && <><h2 className="text-2xl font-semibold">{top.outcome}</h2><Summary entry={top}/></>}
          {owner && <button className="rounded bg-white text-[#09375f] px-4 py-2" onClick={onEdit}>Review qualification</button>}
          {!owner && <p>Only the pursuit owner can record or revise this decision.</p>}
        </section>
      </div>
    </>}
    {!overview && owner && <>
      <div className="flex flex-wrap gap-3">{["Eligibility & scope","Business fit","Decision"].map((name,i)=>
        <button key={name} className={step===i?action:link} aria-pressed={step===i} onClick={()=>jump(i)}>{name}</button>)}</div>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <section className={box}>
          {step===1 && <><label>Industry<select aria-label="Industry" className={control} value={a.industry} onChange={e=>edit({industry:e.target.value})}>
            {industries.map(x=><option key={x}>{x}</option>)}</select></label>
            <p>70/30 is a portfolio target. Exceptions need independent approval.</p>
            {result.exception && field("exception","Strategic exception rationale")}</>}
          {a.ratings.map((r,i)=>step===(i===0?0:1) && <div key={i} className="space-y-2 border-b pb-4">
            <strong>{checks[i][0]}</strong><p>{checks[i][1]}{i===0?" · Failed means a mandatory term cannot be met.":""}</p>
            <select aria-label={checks[i][0]} className={control} value={r.status} onChange={e=>edit({ratings:a.ratings.map((v,j)=>j===i?
              {status:e.target.value as typeof r.status,note:""}:v)})}>{answers.map(x=><option key={x}>{x}</option>)}</select>
            <input aria-label={checks[i][0]+" evidence"} placeholder="Supporting evidence or open question" className={control} value={r.note}
              onChange={e=>edit({ratings:a.ratings.map((v,j)=>j===i?{...v,note:e.target.value}:v)})}/>
          </div>)}
          {step===0 && <><strong>Scope by workstream</strong>
            {a.scopes.map((s,i)=><div key={i}>
              <input aria-label={"Workstream "+(i+1)} className={control} placeholder="Workstream name" value={s.name}
                onChange={e=>edit({scopes:a.scopes.map((v,j)=>i===j?{...v,name:e.target.value}:v)})}/>
              <select aria-label={"Role "+(i+1)} className={control} value={s.role}
                onChange={e=>edit({scopes:a.scopes.map((v,j)=>i===j?{...v,role:e.target.value,detail:""}:v)})}>
                {roles.map(x=><option key={x}>{x}</option>)}</select>
              {s.role!=="Aberdeen" && <input aria-label={"Scope detail "+(i+1)} className={control} value={s.detail} placeholder="Partner or responsibility boundary"
                onChange={e=>edit({scopes:a.scopes.map((v,j)=>i===j?{...v,detail:e.target.value}:v)})}/>}
              {a.scopes.length>1 && <button className={link} onClick={()=>edit({scopes:a.scopes.filter((_,j)=>j!==i)})}>Remove workstream</button>}
            </div>)}
            <button className={link} onClick={()=>edit({scopes:[...a.scopes,...blank().scopes]})}>Add workstream</button></>}
          {step<2?<button className={action} onClick={()=>jump(step+1)}>Continue</button>:<>
            <label>Lead decision<select aria-label="Lead decision" className={control} value={pick}
              onChange={e=>{set(a);choose(e.target.value as Outcome);}}>{outcomes.map(x=><option key={x}>{x}</option>)}</select></label>
            {field("win","Strongest reason to win")}{field("risk","Biggest risk")}
            {pick==="Bid with conditions" && <>{field("condition","Conditions to resolve")}{field("owner","Responsible lead")}{field("due","Review by")}</>}
            {field("reason","Decision rationale")}
            {problem && <p>{problem}</p>}
            <button disabled={!!problem || conflict || !draft} className={action} onClick={submit}>Record decision</button>
          </>}
        </section>
        <section className={box}><strong>Recommendation · {result.recommendation}</strong>
          <p>{result.fit} · {result.owned} of {a.scopes.length} workstreams owned</p>
          {[...result.stops,...result.issues].map((x,i)=><p key={i}>{x}</p>)}
          <p>Recording qualification does not approve strategy, exceptions or client release.</p>
        </section>
      </div>
    </>}
    {history}
  </fieldset>;
}
