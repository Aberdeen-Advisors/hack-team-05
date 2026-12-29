export * from "../../lib/qualification/model";
import type { Assessment } from "../../lib/qualification/model";
export function example():Assessment{
  return {industry:"Retail",ratings:[
    "No disqualifying terms in the sample brief.","Buyer reports $820M annual sales.",
    "Store operations redesign across 12 locations.","COO owns the operating model.",
    "Delivery estimate fits the target margin.","Finance has not confirmed spending authority.",
    "Weekly steering reviews and store-level KPIs.","Operations lead introduced the pursuit team.",
    "Pilot controls before expanding to all stores.","Verify a comparable workforce engagement.",
    "Confirm the workforce lead’s start date."
  ].map((note,i)=>({status:[5,9,10].includes(i)?"Open":"Confirmed",note})),
  scopes:["Store controls","Workforce planning","Pricing response"].map(name=>({name,role:"Aberdeen",detail:""})),
  win:"We can pilot the controls in stores before a wider rollout.",
  risk:"Unconfirmed budget authority could delay mobilization.",
  reason:"",exception:"",condition:"Verify funding, staffing availability and a comparable engagement.",owner:"Morgan Lee",due:"2027-01-12"};
}
