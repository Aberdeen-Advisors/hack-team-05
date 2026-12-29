import type {Entry} from "./register";

export function obligation(text:string){
  text=text.replace(/\s+/g," ");
  const optional=/\b(?:optional|not (?:mandatory|required|obligated)|may at its discretion)\b/i.test(text);
  const prohibited=/\b(?:shall not|must not|may not|prohibited|forbidden|do not)\b/i.test(text);
  const binding=!optional && (prohibited || /\b(?:must|shall|required|mandatory|agrees to|is responsible for|no later than|deadline|due date)\b/i.test(text));
  const after=/\b(?:post[- ]award|upon award|after award|following award|during (?:the )?contract|contractor|successful (?:bidder|vendor)|selected (?:vendor|supplier))\b/i.test(text);
  const deliverable=!prohibited && !optional && (/\bdeliverables?\b/i.test(text) ||
    (after && /\b(?:provide|deliver|furnish|submit|produce|issue|supply|report|reports|plan|workbook)\b/i.test(text)));
  const dates=text.match(/\b(?:within\s+)?\d+\s+(?:(?:business|calendar)\s+)?(?:hours?|days?|weeks?|months?)\b|\b\d{4}-\d{2}-\d{2}\b|\b(?:daily|weekly|monthly|quarterly|annually)\b/gi)??[];
  return {optional,prohibited,binding,deliverable,dates};
}

export function contractIssues(row:Entry){
  const o=obligation(row.quote),issues:string[]=[];
  if(o.binding && row.mandatory==="No") issues.push("Check the explicit obligation marked optional.");
  if(o.optional && row.mandatory==="Yes") issues.push("Check the optional clause marked mandatory.");
  if(o.prohibited && row.category!=="Constraint") issues.push("Record the prohibition as a constraint.");
  if(o.deliverable && row.category!=="Contractual deliverable")
    issues.push("Separate the contractual output from the work to produce it.");
  if(row.category==="Contractual deliverable"){
    if(!row.owner || row.mandatory==="Unknown") issues.push("Assign a deliverable owner and confirm mandatory status.");
    if(o.dates.length && !row.deadline) issues.push("Record the stated delivery timing.");
  }
  const recorded=obligation(row.deadline).dates.map(t=>t.toLowerCase().replace(/^within\s+/,""));
  if(row.deadline && o.dates.length && o.dates.some(t=>!recorded.includes(t.toLowerCase().replace(/^within\s+/,""))))
    issues.push("Reconcile timing with the source ("+o.dates.join(", ")+").");
  return issues;
}

export function passageIssues(row:Entry,passage:string){
  const o=obligation(row.quote),issues:string[]=[];
  const words=passage.toLowerCase().replace(/\s+/g," ");
  if(row.category==="Contractual deliverable" && !/\b(deliver|submit|furnish|provide|produce|issue|supply|send|publish|file)\b/i.test(passage))
    issues.push("Activity alone does not commit to providing the output.");
  if(o.prohibited && !/\b(not|never|prohibited|without|avoid|forbidden|no)\b/i.test(passage))
    issues.push("The restriction may have been reversed.");
  for(const date of o.dates){
    const expected=date.replace(/^within\s+/i,"").toLowerCase();
    if(!new RegExp("\\b"+expected+"\\b","i").test(words)) issues.push("Check the required timing of "+date+".");
  }
  if(row.consequence!=="Rejection" && /\b(?:disqualif\w+|reject(?:ion|ed)?|non[- ]?responsive)\b/i.test(words))
    issues.push("The selected clause does not establish rejection.");
  const amounts=(s:string)=>(s.match(/(?:[$£€]|\b(?:USD|CAD|EUR))\s*\d[\d,]*(?:\.\d+)?/gi)??[])
    .map(m=>m.toUpperCase().replace(/[\s,]/g,""));
  for(const amount of amounts(passage)){
    if(!amounts(row.quote).includes(amount)) issues.push("Verify the unsupported price against an authorized source.");
  }
  if(!o.prohibited && o.binding && /\b(?:might|may choose|optional|do not commit|will not|cannot|not required)\b/i.test(passage))
    issues.push("Check whether the proposal weakens the obligation.");
  return [...new Set(issues)];
}
