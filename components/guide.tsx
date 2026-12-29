"use client";

import {useEffect,useState} from "react";
import {guidance,type Facts,type Destination} from "../lib/qualification/guide";

export function Guide({id,open}:{id:string;open:(to:Destination)=>void}){
  const [revision,refresh]=useState(0);
  const [data,set]=useState<Facts|null>();
  useEffect(()=>{
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function read(){
      try{
        const result=await fetch("/api/pursuit/"+id+"/guide",{cache:"no-store",signal:controller.signal});
        if(!result.ok)throw Error();
        const facts:Facts=await result.json();
        if(controller.signal.aborted)return;
        set(facts);
        if(["queued","leased","running"].includes(facts.state))timer=setTimeout(read,4000);
      }catch{if(!controller.signal.aborted)set(null);}
    }
    function reload(){set(undefined);refresh(n=>n+1);}
    window.addEventListener("focus",reload);
    window.addEventListener("qualification-saved",reload);
    void read();
    return ()=>{
      clearTimeout(timer);controller.abort();
      window.removeEventListener("focus",reload);
      window.removeEventListener("qualification-saved",reload);
    };
  },[id,revision]);
  if(!data)return data===null?<p role="alert">Unable to verify readiness. <button className="underline" onClick={()=>refresh(n=>n+1)}>Retry</button></p>:
    <p role="status">Checking the latest pursuit decisions…</p>;
  const now=new Date();
  const today=new Date(now.valueOf()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const {actions,strategy,proposal}=guidance(data,today);
  const groups=[...Object.entries({Requirements:[...data.blockers,...data.warnings],Evidence:data.proof,Review:data.trace})];
  return <section aria-label="Pursuit guidance" className="space-y-4 rounded-xl border bg-white p-5 text-sm text-[#09375f]">
    <div className="flex justify-between gap-2"><h2 className="text-lg font-semibold">Next action</h2>
      <button className="underline" onClick={()=>{set(undefined);refresh(n=>n+1);}}>Refresh readiness</button></div>
    {actions.map(({title,to,lead,due,timing},i)=><div key={i}
      className={"flex flex-wrap gap-3 items-center justify-between "+(i?"border-t pt-3":"rounded-lg bg-[#eef5fa] p-4")}>
      <div className="min-w-0 break-words"><p className={i?"font-medium":"text-base font-semibold"}>{title}</p>
        <p>{lead} {due && <strong className={timing==="Overdue"?"text-red-800":""}> · {timing} {due}</strong>}</p></div>
      <button onClick={()=>open(to)} className={i?"underline":"rounded-lg bg-[#09375f] text-white px-4 py-2"}>Open {to}</button>
    </div>)}
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="border-l-4 border-[#09375f] pl-3">Strategy<p className="font-semibold">{strategy}</p></div>
      <div className="border-l-4 border-[#09375f] pl-3">Proposal<p className="font-semibold">{proposal}</p></div>
    </div>
    {groups.map(([name,items])=>items.length>0 && <details key={name}>
      <summary className="cursor-pointer font-medium">{name} · {items.length} open</summary>
      <ul className="list-disc pl-5">{items.map((v,i)=><li key={i}>{v}</li>)}</ul>
      <button className="underline" onClick={()=>open(name as Destination)}>Go to {name}</button>
    </details>)}
    <p className="text-xs">Internal rehearsal only. Evidence selections require verification. Client release requires separate review.</p>
  </section>;
}
