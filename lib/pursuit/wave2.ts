// One reserved synthetic exercise. These checks are additional to active membership.
export const exerciseId="6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882";
export const exerciseText="1. The supplier must deliver a retail controls report across 12 stores within 5 business days.";
export function reserved(id:string){
  return id.replace(/[{}\s-]/g,"").toLowerCase()===exerciseId.replaceAll("-","");
}
export function wavePilot(id:string,subject:string){
  return id===exerciseId && process.env.VERCEL_ENV==="preview" &&
    process.env.VERCEL_GIT_COMMIT_REF==="feature/entra-sign-in" &&
    process.env.PURSUIT_NAMESPACE==="preview" && !process.env.PURSUIT_LOCAL_JOBS &&
    !!subject && (process.env.PURSUIT_WAVE2_PILOTS??"").split(",").map(s=>s.trim()).includes(subject);
}
