import type {Outcome} from "./model";

export type Facts={
  decision?:Outcome; stale:boolean; condition?:{task:string;lead:string;due:string};
  approved:boolean; blockers:string[]; warnings:string[]; proof:string[]; trace:string[];
  state:string; saved:number; current:boolean; complete:boolean; strategyValid:boolean;
};
export const sections=["Overview","Qualification","Requirements","Strategy","Evidence","Solution","Proposal","Review","Team"] as const;
export type Destination=typeof sections[number];
export function guidance(f:Facts,today:string){
  const actions:{to:Destination;title:string;lead:string;due?:string;timing?:string}[]=[];
  function add(to:Destination,title:string,lead="Pursuit owner",due?:string){
    const timing=due?(due<today?"Overdue":due===today?"Due today":"Due"):undefined;
    actions.push({to,title,lead,due,timing});
  }
  const paused=f.decision==="No-bid";
  const conditional=f.decision==="Bid with conditions";
  const active=["queued","leased","running"].includes(f.state);
  const uncertain=f.state==="uncertain";
  const ready=f.decision==="Bid" && !f.stale && f.approved;
  const reviewed=ready && f.current && f.strategyValid;
  const drafted=reviewed && f.complete;
  if(uncertain)add("Strategy","Check the unconfirmed attempt before retrying");
  if(paused)add("Qualification","Pursuit paused. Review the No-bid decision");
  else{
    if(!f.decision)add("Qualification","Assess eligibility and record a decision");
    if(conditional && f.condition){
      const c=f.condition;
      add("Qualification",c.task,c.lead,c.due);
    }
    if(!f.approved)add("Requirements",f.blockers[0]||"Review and approve the requirement register");
    if(f.stale)add("Qualification","Reconfirm the decision against the latest inputs");
    if(conditional)add("Qualification","Record a revised Bid after resolving conditions");
    if(f.approved && !f.stale && f.decision && !uncertain){
      if(active && f.current)add("Strategy","Check rehearsal progress · "+f.saved+"/5 saved");
      else if(f.state==="review" && f.current){
        if(ready)add("Strategy","Review the strategy and approve continuation");
      }else if(!drafted && (!conditional || !f.complete))
        add("Strategy",f.state==="idle"?"Start the local strategy rehearsal":"Review prior work and restart the rehearsal");
      if(f.proof.length)add("Evidence","Review outstanding evidence");
      if(f.warnings.length)add("Requirements","Resolve requirement coverage warnings");
      if(drafted && f.trace.length)add("Review","Check unmatched proposal passages");
      if(drafted && !f.trace.length && !f.proof.length && !f.warnings.length)
        add("Proposal","Read the draft before internal handoff");
    }
  }
  return {actions,
    strategy:paused?"Paused":!f.approved || !f.decision || f.stale?"Inputs required":
      conditional?"Conditional · approval paused":reviewed?"Approved":f.current && f.state==="review"?"Awaiting owner approval":
      active && f.current?"In progress":"Ready for rehearsal",
    proposal:paused?"Paused":!reviewed?"Awaiting current strategy":!drafted?"Draft pending":
      f.trace.length || f.proof.length || f.warnings.length?"Review gaps":"Ready for internal review"};
}
