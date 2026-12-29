"use client";
import {useState} from "react";
import type {Register} from "../lib/intake/register";
import type {Decision,Trace} from "../lib/intake/trace";
import {passageIssues} from "../lib/intake/obligations";

const labels:Record<string,string>={executiveSummary:"Executive summary",ourUnderstanding:"Our understanding",
  proposedApproach:"Proposed approach",whyAberdeen:"Why Aberdeen"};
const button="bg-primary text-primary-foreground rounded px-3 py-2 disabled:opacity-50";
export function ProposalTrace({id,data}:{id:string;data:Register}){
  const [view,setView]=useState<Trace>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [focus,setFocus]=useState("");
  const [choice,setChoice]=useState<string>();
  const [reason,setReason]=useState("");
  async function load(d?:Decision){
    setBusy(true);setError("");
    try{
      const res=await fetch("/api/pursuit/"+id+"/trace",d?{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify(d)}:{cache:"no-store"});
      const result=await res.json();
      if(!res.ok || result.register!==data.approved) throw Error(result.error??"Reload the register to review this draft.");
      setView(result);setChoice(undefined);setReason("");
    }catch(e){setError(e instanceof Error?e.message:"Reload the draft.");setView(undefined);}
    finally{setBusy(false);}
  }
  const link=view?.links.find(l=>l.id===focus)??view?.links[0];
  const row=data.rows.find(r=>r.id===link?.id);
  const file=data.files.find(f=>f.digest===row?.source);
  const selected=choice??link?.decision?.passage??link?.suggested[0]??"";
  const match=view?.passages.find(p=>p.key===selected);
  const warnings=match && row?passageIssues(row,match.text):[];
  return <fieldset disabled={busy} className="border rounded-lg p-4 space-y-3 min-w-0">
    <div className="flex justify-between items-center gap-3">
      <strong>Proposal traceability</strong>
      <button className={button} onClick={()=>load()}>{view?"Refresh proposal":"Compare saved proposal"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {view && link && row && file && <>
      <p>{view.links.filter(l=>l.decision?.passage).length} confirmed · {view.links.filter(l=>l.decision && !l.decision.passage).length} gaps · {view.links.filter(l=>!l.decision).length} unreviewed</p>
      <p>Suggestions use shared wording. Verify the commitment and its exceptions in context. Refresh after editing the proposal.</p>
      <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
        <div className="max-h-80 overflow-auto">
          {view.links.map(l=><button key={l.id} type="button" aria-pressed={l.id===row.id}
            className="block w-full text-left border-b p-2 aria-pressed:bg-muted"
            onClick={()=>{setFocus(l.id);setChoice(undefined);setReason("");}}>
            <strong>{l.id}</strong> · {l.decision?(l.decision.passage?"Confirmed":"Gap"):l.suggested.length?"Suggested":"No match"}
          </button>)}
        </div>
        <div className="space-y-2 min-w-0">
          <strong>{row.id} · {row.category} · {row.workstream}</strong>
          <p>{file.name} · {file.edition} · {file.unit} {row.location}{row.end?"–"+row.end:""} · {row.number}</p>
          <blockquote className="border-l-2 pl-3 whitespace-pre-wrap">{row.quote}</blockquote>
          <p>Owner {row.owner||"unassigned"} · Timing {row.deadline||"unspecified"} · Word {row.word||"—"} · Slide {row.slide||"—"}</p>
          {link.decision && <p>Last review · {link.decision.reason}</p>}
          <label>Proposal passage<select className="block w-full rounded border p-2 bg-background" value={selected} onChange={e=>setChoice(e.target.value)}>
            <option value="">Record a gap</option>
            {view.passages.map(p=><option key={p.key} value={p.key}>
              {link.suggested.includes(p.key)?"Suggested · ":""}{labels[p.section]} · paragraph {Number(p.key.split("/")[1])+1}
            </option>)}
          </select></label>
          {match && <p className="p-3 bg-muted rounded whitespace-pre-wrap">{match.text}</p>}
          {warnings.map(w=><p key={w} className="font-medium">{w}</p>)}
          <label>Review rationale<input className="block w-full bg-background border rounded p-2" value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
          <button className={button} disabled={!reason.trim()||!!warnings.length} onClick={()=>load({
            version:view.version,register:view.register,sequence:view.sequence,row:row.id,passage:selected,reason})}>
            {match?"Confirm passage":"Save gap"}
          </button>
        </div>
      </div>
    </>}
  </fieldset>;
}
