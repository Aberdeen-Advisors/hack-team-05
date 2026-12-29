import {useState,useEffect,type ReactNode} from "react";
import {LayoutDashboard,ClipboardCheck,Files,Compass,Library,Layers3,FileText,ListChecks,
 ArrowRight,ChevronRight,CalendarDays,UserRound,CheckCircle2,CircleDashed,OctagonX,RotateCcw,ShieldCheck} from "lucide-react";
import {SyntheticSearch} from "../../components/synthetic-search";
import {ProposalTrace} from "../../components/proposal-trace";
import type {Register} from "../../lib/intake/register";
import {answers,assess,checks,example,industries,missing,outcomes,roles,type Assessment,type Outcome} from "./qualification";

const pages=["Overview","Qualification","Requirements","Strategy","Evidence","Solution","Proposal","Review"];
const icons=[LayoutDashboard,ClipboardCheck,Files,Compass,Library,Layers3,FileText,ListChecks];
const summaries=["","Decide whether this opportunity merits an investment.","Check each buyer request against its original wording.","Working assumptions for the next strategy discussion.","Find examples and verify their limitations.","Review the proposed scope and responsibilities.","Read the illustrative draft before checking coverage.","Compare draft passages against the approved requirements."];
type RecordItem={basis:Assessment;pick:Outcome;time:string};
function Panel({title,children}:{title:string;children:ReactNode}){
 return <section className="panel"><h2>{title}</h2>{children}</section>;
}
function Mark({state}:{state:string}){
 const Icon=state==="Confirmed"?CheckCircle2:state==="Open"?CircleDashed:OctagonX;
 return <span className={"mark "+state}><Icon size={16}/>{state}</span>;
}
export function Desk({data,draft,logo}:{data:Register;draft:Record<string,string>;logo:string}){
 const [tab,change]=useState(0);
 const [a,set]=useState(example);
 const [counts,refreshCounts]=useState({evidence:0,review:0});
 const [records,record]=useState<RecordItem[]>([]);
 useEffect(()=>{
   function update(e:Event){refreshCounts((e as CustomEvent).detail);}
   window.addEventListener("demo-progress",update);
   return ()=>window.removeEventListener("demo-progress",update);
 },[]);
 const [override,choose]=useState<Outcome>();
 const [anchor,jump]=useState(0);

 const {recommendation,fit,issues,stops,owned,exception}=assess(a);
 const drivers=[...stops,...issues];
 const top=records[0];
 const current=!!top && JSON.stringify(a)===JSON.stringify(top.basis);
 const pick=override??recommendation;
 const problem=missing(a,pick);
 const active=current && tab!==1?top.pick:recommendation;
 const next=current && active==="Bid"?3:1;
 function status(i:number){
   const r=a.ratings[i];
   if(r.status==="Failed")return "Failed";
   return r.note.trim() && (i!==1 || fit==="ICP-aligned")?r.status:"Open";
 }
 const completed=a.ratings.filter((_,i)=>status(i)==="Confirmed").length;
 function go(i:number){
   change(i);jump(0);
   requestAnimationFrame(()=>{window.scrollTo(0,0);document.querySelector<HTMLElement>("#heading")?.focus({preventScroll:true});});
 }
 function edit(p:Partial<Assessment>){set({...a,...p});if(p.ratings||p.scopes||p.industry||p.exception!==undefined) choose(undefined);}
 function field(key:"reason"|"owner"|"win"|"risk"|"exception"|"due"|"condition",label:string){
   return <label className="field">{label}<input type={key==="due"?"date":"text"} value={a[key]}
    onChange={e=>edit({[key]:e.target.value})}/></label>;
 }
 function link(label:string,i:number){return <button className="link" onClick={()=>go(i)}>{label}<ArrowRight size={16}/></button>;}
 function decision(){return <div className="decision">
   <small>{current && tab!==1?"RECORDED DECISION":"RECOMMENDATION"}</small>
   <h2>{active}</h2>
   <p>{current && tab!==1?top.basis.reason:stops[0]??(issues.length?issues.length+" open checks. "+issues[0]:"Eligibility, scope and business checks are clear.")}</p>
   <div className="line"><span>{fit}</span><span>{owned} of {a.scopes.length} workstreams owned</span></div>
   {tab===0?<button className="primary inverse" onClick={()=>go(next)}>{next===3?"Open strategy":current?"Review decision":"Review qualification"}<ArrowRight size={17}/></button>:
     anchor!==2 && <button className="primary inverse" onClick={()=>{jump(2);window.scrollTo(0,0);}}>Go to decision<ArrowRight size={17}/></button>}
 </div>;}
 function follow(d:string){
   const i=checks.findIndex(c=>d.startsWith(c[0]+" ·"));
   go(1);
   if(i>0 || d.includes("profile") || d.includes("exception"))jump(1);
   if(i>=0)requestAnimationFrame(()=>{
     const el=document.getElementById("check-"+i);
     el?.scrollIntoView({block:"center"});el?.focus({preventScroll:true});
   });
 }
 const history=<Panel title="Decision history">{!records.length?<p>No decision recorded in this session.</p>:records.map((r,i)=>
   <details key={records.length-i}><summary>#{records.length-i} · {r.pick} · {r.time}</summary>
     <p>{r.basis.reason}</p><p>{assess(r.basis).fit} · {r.basis.industry}</p>
     <p>Win driver · {r.basis.win}</p><p>Risk · {r.basis.risk}</p>
     {r.basis.exception && <p>Exception · {r.basis.exception}</p>}
     {r.pick==="Bid with conditions" && <p>{r.basis.condition} · {r.basis.owner} · {r.basis.due}</p>}
     {r.basis.scopes.map(s=><p key={s.name}>{s.name} · {s.role} {s.detail}</p>)}
     {r.basis.ratings.map((r,j)=><p key={j}>{checks[j][0]} · {r.status} · {r.note}</p>)}
   </details>)}</Panel>;
 return <div className="desk">
 <header><div className="lockup"><span role="img" aria-label="Aberdeen Advisors" style={{backgroundImage:"url("+logo+")"}}/>
 <b>Pursuit Accelerator</b></div><div className="session"><span>Offline sample</span><button title="Reset sample" aria-label="Reset sample" onClick={()=>{if(confirm("Clear this session and restart the sample?"))location.reload();}}><RotateCcw size={17}/></button><b>ML</b></div></header>
 <div className="shell">
 <aside><small>PURSUIT WORKSPACE</small><nav>{pages.map((p,i)=>{
 const Icon=icons[i];return <button key={p} aria-label={p} aria-current={tab===i?"page":undefined} onClick={()=>go(i)}><Icon size={18}/>{p}
 {i===1 && drivers.length>0 && <span>{drivers.length}</span>}</button>;})}</nav>
 <div className="foot"><ShieldCheck size={19}/><strong>Internal rehearsal</strong><p>Fictional data. Changes reset when you refresh.</p></div></aside>
 <main><div className="trail">Northline Retail <ChevronRight size={14}/> <b>{pages[tab]}</b>
 <select aria-label="Workspace section" value={tab} onChange={e=>go(Number(e.target.value))}>{pages.map((p,i)=><option key={p} value={i}>{p}</option>)}</select></div>
 <div className="headline"><h1 tabIndex={-1} id="heading">{tab===0?"Northline Retail":pages[tab]}</h1>
 <span className="badge">{current?top.pick:top?"Decision needs review":"Decision pending"}</span></div>
 <p className="subtitle">{tab===0?"Store operations & workforce planning":summaries[tab]}</p>
 {tab===0 && <div className="meta"><span><UserRound size={16}/> Morgan Lee · Pursuit lead</span><span><CalendarDays size={16}/> Response due Jan 22, 2027</span></div>}
 {current && active==="No-bid" && <p className="notice">Pursuit paused. Review the existing record or reopen qualification before investing further effort.</p>}
 {tab===0 && <div className="columns">
 <div className="stack"><Panel title="Qualification at a glance">
 <div className="line"><p>{completed} of {checks.length} checks confirmed</p>{link("See all checks",1)}</div>
 <div className="segments">{a.ratings.map((_,i)=><span key={i} className={status(i)}/>)}</div>
 {[[0,"Eligibility"],[1,"Client profile"],[4,"Financial fit"],[5,"Budget authority"],[9,"Relevant experience"],[10,"Delivery capacity"]].map(([i,title])=>{
 return <div className="listrow" key={i}><span>{title}</span><Mark state={status(Number(i))}/></div>;})}
 </Panel>
 <Panel title="Buyer priorities"><p>Introduce a five-day controls report, explain staffing changes and supply a rate card for the proposed work.</p>{link("Inspect 3 requirements",2)}
 <div className="line progress-links"><button className="link" onClick={()=>go(4)}>Evidence choices · {counts.evidence}</button>
 <button className="link" onClick={()=>go(7)}>{counts.review} of 3 responses reviewed</button></div></Panel></div>
 <div className="stack">{decision()}<Panel title="Next actions">
 {current && active==="No-bid"?<p>Retain the rationale for the next opportunity review.</p>:<>
 {current && active==="Bid with conditions" && <p>{a.condition} · {a.owner} · {a.due}</p>}
 {drivers.map(d=><button key={d} className="task" onClick={()=>follow(d)}><CircleDashed size={17}/><span>{d}</span><ChevronRight size={15}/></button>)}
 {!drivers.length && link(current?"Review working strategy":"Record the pursuit decision",current?3:1)}
 {link("Check supporting evidence",4)}</>}
 </Panel>{top && history}</div></div>}
 {tab===1 && <>
 <div className="steps">{["Eligibility & scope","Business fit","Decision"].map((p,i)=><button key={p} aria-pressed={anchor===i} onClick={()=>jump(i)}>{i+1}. {p}</button>)}</div>
 <div className="columns assessment"><div className="stack">
 {anchor!==2 && <Panel title={anchor===0?"Can we deliver the work?":"Is this a fit for Aberdeen?"}>
 {anchor===1 && <><label className="field">Industry<select aria-label="Industry" value={a.industry} onChange={e=>edit({industry:e.target.value})}>{industries.map(s=><option key={s}>{s}</option>)}</select></label>
 <p>{fit} · The 70/30 target applies to the portfolio.</p>{exception && field("exception","Why pursue an exception?")}</>}
 {a.ratings.map((r,i)=>anchor===(i===0?0:1) && <div key={i} className="check">
 <div className="line"><b>{checks[i][0]}</b><select id={"check-"+i} aria-label={checks[i][0]} value={r.status} onChange={e=>edit({ratings:a.ratings.map((v,j)=>j===i?{...v,status:e.target.value as typeof r.status,note:""}:v)})}>{answers.map(t=><option key={t}>{t}</option>)}</select></div>
 <p>{checks[i][1]}{i===1?" · $50M–$5B+ in the intake guide.":""}{i===0?" · Failed means the condition cannot be met.":""}</p>
 <input placeholder="Add the basis for this assessment" aria-label={checks[i][0]+" evidence"} value={r.note} onChange={e=>edit({ratings:a.ratings.map((v,j)=>j===i?{...v,note:e.target.value}:v)})}/></div>)}
 </Panel>}
 {anchor===0 && <Panel title="Scope by workstream"><p>Count workstreams, independent of revenue or effort. Name partners and specify exclusions or role changes.</p>
 {a.scopes.map((s,i)=><div className="check" key={i}><div className="line"><b>{s.name}</b>
 <select aria-label={s.name} value={s.role} onChange={e=>edit({scopes:a.scopes.map((v,j)=>j===i?{...v,role:e.target.value,detail:""}:v)})}>{roles.map(t=><option key={t}>{t}</option>)}</select></div>
 {s.role!=="Aberdeen" && <input aria-label={s.name+" detail"} placeholder="Partner, exclusion or role boundary" value={s.detail} onChange={e=>edit({scopes:a.scopes.map((v,j)=>j===i?{...v,detail:e.target.value}:v)})}/>}</div>)}</Panel>}
 {anchor!==2 && <button className="primary" onClick={()=>{jump(anchor+1);window.scrollTo(0,0);}}>{anchor?"Review decision":"Continue to business fit"}<ArrowRight size={16}/></button>}
 {anchor===2 && <Panel title="Record the pursuit decision">
 <p>The pursuit lead owns this decision. Strategy and client release require separate review.</p>
 <label className="field">Lead decision<select aria-label="Lead decision" value={pick} onChange={e=>choose(e.target.value as Outcome)}>{outcomes.map(o=><option key={o}>{o}</option>)}</select></label>
 {field("win","Strongest reason to win")}{field("risk","Biggest risk")}
 {pick==="Bid with conditions" && <>{field("condition","Conditions to resolve")}{field("owner","Responsible lead")}{field("due","Review by")}</>}
 <label className="field">Decision rationale<textarea value={a.reason} onChange={e=>set({...a,reason:e.target.value})} placeholder="Explain the decision and any departure from the recommendation."/></label>
 {problem && <p role="status">{problem}</p>}
 <button disabled={!!problem || (current && pick===top.pick)} className="primary" onClick={()=>{record([{basis:a,pick,time:new Date().toLocaleTimeString()},...records]);choose(undefined);go(0);}}>Record decision<ArrowRight size={16}/></button>
 </Panel>}
 </div><div className="stack">{decision()}<Panel title="Decision drivers">{drivers.length?drivers.map(d=><p key={d}>{d}</p>):<p>All checks are clear.</p>}</Panel>{history}</div></div></>}
 {tab===2 && <div className="stack">{data.rows.map(r=>{const f=data.files.find(f=>f.digest===r.source)!;return <Panel key={r.id} title={r.id+" · "+r.workstream}>
 <p>{r.quote}</p><p>{f.name} · {f.unit} {r.location} · {r.category} · {r.consequence}</p>
 {link("Check evidence",4)}</Panel>;})}</div>}
 {tab===3 && <div className="stack"><Panel title="Working hypothesis"><p>{a.win}</p><p>Evidence decisions this session · {counts.evidence}. Confirm each example before use.</p><h3>Risk to test</h3><p>{a.risk}</p>{link("Check the evidence",4)}</Panel><Panel title="Strategy approval pending"><p>Test whether a store pilot would produce more credible results than a company-wide rollout. Compare alternatives and select a direction in W2.3B.</p></Panel></div>}
 <div className="panel" hidden={tab!==4}><SyntheticSearch id="demo" data={data}/></div>
 {tab===5 && <Panel title="Delivery boundaries">{a.scopes.map(s=><div key={s.name} className="check"><b>{s.name} · {s.role}</b><p>{s.detail||"Confirm staffing and timing before commitment."}</p></div>)}{link("Review scope",1)}</Panel>}
 {tab===6 && <div className="stack"><p className="notice">Illustrative draft with intentional review issues. No client release.</p>{Object.entries(draft).map(([title,text])=><Panel key={title} title={title}><p>{text}</p></Panel>)}{link("Check proposal coverage",7)}</div>}
 <div className="stack" hidden={tab!==7}><div className="panel"><ProposalTrace id="demo" data={data}/></div>{history}</div>
 </main></div></div>;
}
