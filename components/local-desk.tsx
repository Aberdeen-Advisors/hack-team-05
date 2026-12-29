"use client";

import {useState} from "react";
import {LayoutDashboard,ClipboardCheck,Files,Compass,Library,Layers3,FileText,ListChecks,Users} from "lucide-react";
import type {PursuitRecord} from "../lib/pursuit/store";
import type {EngineName} from "../lib/engines/run";
import {Qualification} from "./qualification";
import {Team} from "./team";
import {Intake} from "./intake";
import {Workspace} from "./workspace";

import {Guide} from "./guide";
import {sections as labels} from "../lib/qualification/guide";
const icons=[LayoutDashboard,ClipboardCheck,Files,Compass,Library,Layers3,FileText,ListChecks,Users];
const engines:Record<number,EngineName>={2:"understand",3:"strategize",4:"match",5:"design",6:"create"};
export function LocalDesk({pursuit,access,preview}:{preview?:boolean;pursuit:PursuitRecord;access:{role:string;sections:string[]}}){
  const [tab,setTab]=useState(0);
  const [last,remember]=useState<EngineName>("understand");
  function go(i:number){
    if(engines[i])remember(engines[i]);
    setTab(i);window.scrollTo(0,0);
  }
  const id=pursuit.id;
  return <div className="grid gap-6 lg:grid-cols-[210px_minmax(0,1fr)]">
    <nav aria-label="Pursuit workspace" className="rounded-xl bg-[#09375f] text-white p-3 space-y-1 self-start lg:sticky lg:top-24">
      <p className="p-3 text-xs tracking-widest">{preview?"SYNTHETIC PREVIEW":"LOCAL WORKSPACE"}</p>
      <select className="w-full rounded border p-2 lg:hidden" aria-label="Workspace section" value={tab} onChange={e=>go(Number(e.target.value))}>
        {labels.map((name,i)=><option className="text-black" key={name} value={i}>{name}</option>)}
      </select>
      {labels.map((name,i)=>{
        const Icon=icons[i];
        return <button key={name} aria-current={tab===i?"page":undefined} onClick={()=>go(i)}
          className="hidden w-full items-center gap-3 rounded-lg px-3 py-3 text-sm lg:flex hover:bg-white/10 aria-[current=page]:bg-white/20">
          <Icon size={18}/>{name}</button>;
      })}
    </nav>
    <div className="space-y-5 min-w-0">
      <div><p className="text-sm text-muted-foreground">{pursuit.clientName||pursuit.rfp.fileName} · {labels[tab]}</p>
        <h1 className="text-2xl font-semibold text-[#09375f]">{pursuit.opportunityName||"Pursuit"}</h1></div>
      {tab===0 && access.role==="owner" && <Guide id={id} open={to=>go(labels.indexOf(to))}/>}
      {preview && <p className="rounded border p-3 text-sm">Alder Lane exercise · Fixed responses only. Use synthetic notes. No client files, external search or model calls.</p>}
      <div hidden={tab>1}><Qualification id={id} overview={tab===0} onEdit={()=>go(1)}/></div>
      {access.role==="owner" ? <div hidden={![2,4,7].includes(tab)}>
        <Intake preview={preview} id={id} section={tab===4?"evidence":tab===7?"review":"requirements"}/>
      </div> : tab===7 && <p>Proposal trace review is available to the pursuit owner. Use Team to leave a comment.</p>}
      <div hidden={!engines[tab]} className="min-w-0 [&_[role=tablist]]:hidden">
        <Workspace localJobs pursuit={pursuit} access={access} section={last}/>
      </div>
      <div hidden={tab!==8}><Team id={id} role={access.role}/></div>
    </div>
  </div>;
}
