import {z} from "zod";
import {industries,roles,checks,answers,outcomes,type Assessment} from "./model";

const note=z.string().trim().max(2000);
export const basis=z.strictObject({
  industry:z.enum(industries),
  ratings:z.array(z.strictObject({status:z.enum(answers),note})).length(checks.length),
  scopes:z.array(z.strictObject({name:note.min(1),role:z.enum(roles),detail:note})).min(1).max(100)
    .refine(rows=>new Set(rows.map(s=>s.name.toLowerCase())).size===rows.length),
  exception:note,win:note.min(1),risk:note.min(1),reason:note.min(1),
  condition:note,owner:note,due:z.union([z.literal(""),z.iso.date()]),
});
export const recordDecision=z.strictObject({
  command:z.uuid(),base:z.int().nonnegative(),input:z.int().positive(),intake:z.int().nonnegative(),
  outcome:z.enum(outcomes),assessment:basis,
});
export type Submission=z.infer<typeof recordDecision>;
export function blank(names:string[]=[]):Assessment{
  return {industry:"Unconfirmed",ratings:checks.map(()=>({status:"Open",note:""})),
    scopes:(names.length?names:[""]).map(name=>({name,role:"Unconfirmed",detail:""})),
    win:"",risk:"",reason:"",owner:"",condition:"",due:"",exception:""};
}
