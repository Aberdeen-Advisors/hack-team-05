import type {OpportunityBrief} from "./schemas";

// A mandatory explanation may have a scoring consequence. Match the same
// obligation before replacing a speculative penalty with the matrix wording.
export function reconcileRisks(brief:OpportunityBrief){
  const lower=/\b(?:will|would|may)\s+score\s+lower\b/i;
  const penalty=/\b(?:disqualif\w*|reject\w*|nonresponsive)\b/i;
  const words=(s:string)=>new Set(s.toLowerCase().match(/[a-z0-9]{4,}/g)??[]);
  return brief.risksAndConstraints?.map(line=>{
    const match=/^(.*?\b(?:will|would|may)\s+score\s+lower)\s*[-–—]\s*[^.!?]*\brisks?\s+(?:disqualification|rejection)\b[^.!?]*[.]?$/i.exec(line);
    if(!match || /\b(?:never|not|unless|except)\b/i.test(match[1]))return line;
    const tokens=words(match[1]);
    if(tokens.size<10)return line;
    const same=(brief.requirements??[]).filter(r=>{
      const terms=words(r.requirement);
      return [...tokens].filter(t=>terms.has(t)).length/tokens.size>=0.8;
    });
    if(same.length!==1 || !lower.test(same[0].requirement) || penalty.test(same[0].requirement)
      || /\b(?:never|not|unless|except)\b/i.test(same[0].requirement))return line;
    const row=same[0].requirement.trim().replace(/^non-negotiable:\s*/i,"").replace(/\.$/,"");
    const criterion=row.split(/\bscore lower on\s+/i)[1];
    const weights=(brief.evaluationCriteria??[]).filter(c=>criterion && c.toLowerCase().includes(criterion.toLowerCase()))
      .flatMap(c=>c.match(/\b\d+(?:\.\d+)?%/g)??[]);
    const wording=row[0].toUpperCase()+row.slice(1);
    return wording+(weights.length===1?" ("+weights[0]+")":"")+".";
  });
}
