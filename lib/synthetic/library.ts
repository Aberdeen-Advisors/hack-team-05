// Fictional exercises only. No retrieval adapter, remote identifiers or production credentials.
export type Example={
  collection:string; common:boolean; classification:string; status:string; expires?:string;
  engagement:string; document:string; version:number; current:number; chunk:string; filename:string;
  locator:string; text:string; passage:string; verified:boolean; use:string;
  problem:string[]; scope:string[]; industry:string[]; scale:string[]; outcome:string[];
  year:number; result:"achieved"|"target"; limitation:string;
};
function example(id:string,title:string,passage:string,tags:Pick<Example,"problem"|"scope"|"industry"|"scale"|"outcome"|"year"|"result"|"limitation">):Example{
  return {collection:"synthetic-w22",common:true,classification:"training",status:"approved",
    engagement:id,document:"SYN-"+id,version:1,current:1,chunk:"p2",filename:title+" — fictional exercise.txt",
    locator:"Paragraph 2",text:"Training exercise only. All entities and results are fictional.\n\n"+passage,
    passage,verified:true,use:"Internal synthetic rehearsal only",...tags};
}
export const library:readonly Example[]=[
  example("01","Willow Quay controls",
    "A fictional retail group piloted a controls report across 12 stores. The controls team delivered the report within 5 business days in all four test cycles.",{
    problem:["controls report","control reporting","control reports"],scope:["business days","reporting","deliver","report"],
    industry:["retail","grocery"],scale:["12 stores","multi-site"],outcome:["timeliness","business days","on time"],
    year:2025,result:"achieved",limitation:"Four simulated cycles. Does not establish capacity at a larger scale."}),
  example("02","Harbor Mill assurance",
    "The fictional audit team defined a quarterly controls report for three plants. Its target was to reduce late reports by 20%. The pilot ended before measurement.",{
    problem:["controls report","audit reporting"],scope:["quarterly","report","audit"],industry:["manufacturing"],
    scale:["three plants"],outcome:["late reports"],year:2026,result:"target",limitation:"Planned target only. No measured reduction or delivery time."}),
  example("03","Juniper Row scheduling",
    "A fictional chain tested staffing changes at six shops. Shift leads compared staffing ratios and crew feedback before adjusting the rota. Benefits were outside scope.",{
    problem:["staffing changes","staffing ratios","workforce scheduling"],scope:["crew feedback","shift","scheduling","rota"],
    industry:["retail","grocery"],scale:["six shops"],outcome:["feedback"],year:2024,result:"achieved",
    limitation:"Scheduling method only. No evidence about wages, benefits or brand impact."}),
  example("04","Elm Landing planning",
    "A fictional outdoor retailer mapped ERP dependencies and validated the data migration sequence at two warehouses. The exercise covered inventory interfaces.",{
    problem:["erp modernization","erp migration","data migration"],scope:["inventory","interfaces","migration sequence","dependencies"],
    industry:["outdoor","retail"],scale:["two warehouses"],outcome:["validated","validation"],year:2018,result:"achieved",
    limitation:"Older planning exercise. No production cutover or commercial terms."}),
  example("05","Brook Orchard operations",
    "A fictional beverage producer compared packaging cost scenarios across three bottling lines. The exercise identified cost drivers without changing shelf prices.",{
    problem:["packaging cost","margin pressure","cost drivers"],scope:["packaging","cost scenarios","bottling"],
    industry:["beverage","consumer goods"],scale:["three bottling lines"],outcome:["shelf prices","cost drivers"],
    year:2023,result:"achieved",limitation:"Scenario analysis. No verified savings or rate card."}),
  example("06","Copper Field review",
    "A fictional panel tested alternative scoring rubrics. Reviewers validated how changes to scoring affected the order of bids.",{
    problem:["updated scoring","scoring rubric"],scope:["scoring","rubrics"],industry:["procurement"],
    scale:["panel"],outcome:["validated"],year:2025,result:"achieved",limitation:"Only a rubric exercise. No award decisions."}),
];
