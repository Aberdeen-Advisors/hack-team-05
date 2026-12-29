"use client";

import { SyntheticSearch } from "./synthetic-search";
import { ProposalTrace } from "./proposal-trace";
import { ReviewIntake } from "./review-intake";
import type { Suggestion } from "../lib/intake/review";
import { useState,type FormEvent } from "react";
import { categories,kinds,type Register,type Entry } from "../lib/intake/register";

const control="block w-full border rounded bg-background p-2 my-1 text-sm";
const action="rounded bg-primary text-primary-foreground px-4 py-2 disabled:opacity-50";
const fields={number:"Original ID (blank if absent)",workstream:"Workstream",owner:"Owner",deadline:"Deadline",
  format:"Response format",word:"Word destination",slide:"Slide destination",evidence:"Evidence reference"};
const choices={category:categories,consequence:["Unspecified","Scoring","Rejection"],
  mandatory:["Unknown","Yes","No"],coverage:["Gap","Partial","Covered"]};

export function Intake({id,section,preview}:{preview?:boolean;id:string;section?:"requirements"|"evidence"|"review"}){
  const [data,setData]=useState<Register & {links?:Record<string,string[]>}>();
  const [files,setFiles]=useState<File[]>([]);
  const [suggest,setSuggest]=useState<Suggestion>();
  const [target,setTarget]=useState("");
  const [source,setSource]=useState("");
  const [end,setEnd]=useState(0);
  const [loc,setLoc]=useState(1);
  const [quote,setQuote]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const url="/api/pursuit/"+id+"/intake";
  function select(row?:Entry & {id:string}){
    setSuggest(undefined);
    setTarget(row?.id??"");setSource(row?.source??"");setEnd(row?.end??0);setLoc(row?.location??1);setQuote(row?.quote??"");
  }
  async function request(body?:FormData|string){
    setBusy(true);setError("");
    try {
      const res=await fetch(url,{cache:"no-store",method:body?"POST":"GET",body,
        headers:typeof body==="string"?{"content-type":"application/json"}:{"x-intake":"local"}});
      const result=await res.json();
      if(!res.ok) throw Error(result.error);
      if(body) window.dispatchEvent(new Event("intake-saved"));
      setData(result);select();setFiles([]);
    }catch(e){setError(e instanceof Error?e.message:"Unable to read register.");}
    finally{setBusy(false);}
  }
  function upload(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if((target || quote || source) && !confirm("Register files and discard the open entry draft?")) return;
    const form=new FormData(e.currentTarget),body=new FormData();
    body.set("version",String(data!.version));
    body.set("metadata",JSON.stringify(files.map((file,i)=>{
      body.append("files",file);
      return {kind:form.get("kind"+i),priority:Number(form.get("priority"+i)),
        edition:form.get("edition"+i),restrictions:form.get("restrictions"+i)};
    })));
    void request(body);
  }
  const prior=data?.rows.find(r=>r.id===target);
  const file=data?.files.find(f=>f.digest===source);
  const part=file?.parts.slice(loc-1,end||loc).join("\n")??"";
  function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(files.length && !confirm("Save this entry and clear the pending file selection?")) return;
    const form=new FormData(e.currentTarget);
    const depends=String(form.get("depends")).split(",").map(s=>s.trim()).filter(Boolean);
    void request(JSON.stringify({version:data!.version,change:{...Object.fromEntries(form),type:"entry",
      target,source,location:loc,end:end>loc?end:undefined,quote,depends}}));
  }
  return <section className="rounded-xl border p-5 text-sm space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Source register · {preview?"Preview exercise":"Local rehearsal"}</h2>
      <button className={action} disabled={busy} onClick={()=>{if(!data || confirm("Discard open edits and reload?")) void request();}}>
        {data?"Reload register":"Open register"}</button>
    </div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {data && <fieldset disabled={busy} key={data.version} className="space-y-4 min-w-0">
      <p role="status">Version {data.version} · {data.files.length} files · {data.rows.length} {data.rows.length===1?"entry":"entries"} · {data.rows.filter(r=>r.needsReview).length} to review</p>
      {section && section!=="requirements" && !data.approved && <p>Approve the current register under Requirements first.</p>}
      {data.approved && <div hidden={!!section && section!=="evidence"}><SyntheticSearch id={id} data={data}
        onLinks={links=>setData(prev=>prev?.version===data.version?{...prev,links}:prev)}/></div>}
      {data.approved && <div hidden={!!section && section!=="review"}><ProposalTrace id={id} data={data}/></div>}
      <div className="space-y-4" hidden={!!section && section!=="requirements"}>
      <p>Synthetic files only. Check extracted text against the originals. Approve current requirements before local drafting. Saved examples do not regenerate text.</p>
      {!preview && <details open={!data.files.length}><summary>Add sources</summary>
        <form onSubmit={upload} className="space-y-3 py-3">
          <label>Choose files (4 MB total)<input className={control} type="file" multiple required accept=".pdf,.docx,.txt,.md"
            onChange={e=>setFiles(Array.from(e.target.files??[]))}/></label>
          {files.map((f,i)=><div key={i+f.name+f.lastModified} className="grid gap-2 md:grid-cols-5">
            <strong className="break-all">{f.name}</strong>
            <label>Type<select name={"kind"+i} className={control}>{kinds.map(k=><option key={k}>{k}</option>)}</select></label>
            <label>Version<input className={control} name={"edition"+i} required/></label>
            <label>Priority (higher wins)<input className={control} type="number" min="1" max="999" name={"priority"+i} required/></label>
            <label>Restrictions<input className={control} name={"restrictions"+i} required/></label>
          </div>)}
          <button className={action} disabled={!files.length}>Register files</button>
        </form>
      </details>}
      {data.files.length>0 && <>
        <ReviewIntake data={data} links={data.links} submit={change=>{
          if((quote||files.length) && !confirm("Discard open edits and record this decision?")) return;
          void request(JSON.stringify({version:data.version,change}));
        }} onSuggestion={item=>{
          if(quote && !confirm("Replace the open wording with this passage?")) return;
          setSuggest(item);setSource(item.source);setEnd(0);setLoc(item.location);setQuote(item.quote);
          document.getElementById("intake-entry")?.scrollIntoView();
        }}/>
        <div className="divide-y">
          {data.rows.map(r=>{
            const f=data.files.find(item=>item.digest===r.source)!;
            return <div key={r.id} className="py-3 grid gap-2 md:grid-cols-[1fr_2fr_auto]">
              <div><strong>{r.id} · rev {r.revision} · {r.category}</strong><p>{r.workstream} · {r.owner||"Unassigned"} · {r.needsReview?"Review required":data.links?.[r.id]?.length?"Internally supported":"Register · "+r.coverage}</p>
                {data.links?.[r.id]?.map(source=><p className="font-medium" key={source}>Internal support · {source}</p>)}</div>
              <div className="break-words"><p>{r.quote}</p><small>{f.name} · {f.edition} · {f.unit} {r.location}{r.end?"–"+r.end:""} · {r.number||"Unnumbered"} · {r.consequence}</small></div>
              <button className="underline" type="button" onClick={()=>select(r)}>Review {r.id}</button>
            </div>;
          })}
        </div>
        <form id="intake-entry" key={target+(suggest?.key??"")} onSubmit={save} className="space-y-3 rounded-lg bg-muted p-4">
          <div className="flex justify-between"><strong>{prior?"Revise "+target:"New register entry"}</strong>
            {prior && <button type="button" className="underline" onClick={()=>select()}>New entry</button>}</div>
          {suggest && <label>Apply passage to<select className={control} value={target} onChange={e=>setTarget(e.target.value)}>
            <option value="">New entry</option>
            {data.rows.map(r=><option key={r.id} value={r.id}>{r.id} · {r.quote.slice(0,80)}</option>)}
          </select></label>}
          {prior && <blockquote>Previous wording · {prior.quote}</blockquote>}
          <label>Source<select aria-label="Source" required className={control} value={source} onChange={e=>{setSuggest(undefined);setSource(e.target.value);setEnd(0);setLoc(1);setQuote("");}}>
            <option value="">Choose source</option>
            {data.files.map(f=><option key={f.digest} value={f.digest}>{f.name} · {f.edition} · {f.kind} · priority {f.priority}</option>)}
          </select></label>
          {file && <>
            <p>Restrictions · {file.restrictions}</p>
            <label>Location ({file.unit} 1–{file.parts.length})<input className={control} type="number" min="1" max={file.parts.length}
              required value={loc||""} onChange={e=>{setEnd(0);setLoc(Number(e.target.value));setQuote("");}}/></label>
            <label>Through {file.unit} (optional)<input className={control} type="number" min={loc} max={file.parts.length}
              value={end||""} onChange={e=>{setEnd(Number(e.target.value));setQuote("");}}/></label>
            <p className="max-h-60 overflow-auto whitespace-pre-wrap break-words bg-background p-3">{part}</p>
            <button type="button" className="underline" onClick={()=>setQuote(part)}>Use entire passage</button>
          </>}
          <label className="block">Exact wording<textarea className={control} required value={quote} onChange={e=>setQuote(e.target.value)}/></label>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(fields).map(([name,title])=><label key={name}>{title}<input className={control} name={name}
              required={name==="workstream"} defaultValue={name==="number" && suggest?suggest.number:prior?.[name as keyof typeof fields]}/></label>)}
            {Object.entries(choices).map(([name,list])=><label key={name} className="capitalize">{name}
              <select className={control} name={name} defaultValue={suggest && name!=="coverage"?suggest[name as "category"|"mandatory"|"consequence"]:prior?.[name as keyof typeof choices]}>
                {list.map(v=><option key={v}>{v}</option>)}</select></label>)}
            <label>Depends on (R1, R2)<input className={control} name="depends" defaultValue={prior?.depends.join(", ")}/></label>
            <label className="sm:col-span-2">Reason for revision or repeated ID<input className={control} name="reason" required={!!prior}/></label>
          </div>
          <button className={action}>{prior?"Save revision":"Save entry"}</button>
        </form>
        <details><summary>Revision history and affected work</summary>
          {[...data.history].reverse().map(({row:r,streams,affected})=>{
            const f=data.files.find(item=>item.digest===r.source)!;
            return <article className="py-3 border-b" key={r.id+"-"+r.revision}>
              <strong>{r.id} · rev {r.revision} · {f.name} · {f.edition} · {f.unit} {r.location}{r.end?"–"+r.end:""} · {r.number}</strong>
              <p>{r.quote}</p><p>{r.reason}</p>
              <p>{r.category} · {r.consequence} · {r.mandatory} mandatory · {r.owner||"Unassigned"} · {r.deadline||"No deadline"}</p>
              <p>Word {r.word||"—"} · Slides {r.slide||"—"} · Dependencies {r.depends.join(", ")||"—"}</p><p>{streams.join(", ")} · Review {affected.join(", ")||"—"}</p>
            </article>;
          })}
        </details>
      </>}
      </div>
    </fieldset>}
  </section>;
}
