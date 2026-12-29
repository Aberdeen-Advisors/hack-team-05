import {createHash} from "node:crypto";
import {library} from "./library";
import {command,type Recorded} from "./search";

export function fingerprint(source:string){
  const file=library.find(f=>[f.document,f.version,f.chunk].join("/")===source);
  return file?createHash("sha256").update(JSON.stringify(file)).digest("hex"):null;
}
export function recordedChoices(history:{rows:{payload:unknown;actor:string;recorded:Date;fingerprint:string}[]}){
      const decisions:Recorded[]=history.rows.map(r=>{
        const d=command.parse(r.payload);
        if(d.action!=="withdraw" && fingerprint(d.source)!==r.fingerprint) d.source="stale/"+d.sequence;
        return {...d,actor:r.actor,time:r.recorded.toISOString()};
      });
  return decisions;
}
