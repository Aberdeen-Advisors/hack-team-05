import { createHash } from "node:crypto";
import mammoth from "mammoth";
import { extractText,getDocumentProxy } from "unpdf";
import { ReviewError,sourceSchema,type Source } from "./register";

export async function extractSource(file:File,metadata:unknown):Promise<Source>{
  if(!file.size || file.size>4000000) throw new ReviewError("Expected a nonempty file up to 4 MB.");
  const buffer=Buffer.from(await file.arrayBuffer());
  const digest=createHash("sha256").update(buffer).digest("hex");
  let parts:string[],unit:Source["unit"];
  if(/\.pdf$/i.test(file.name)){
    const pdf=await getDocumentProxy(new Uint8Array(buffer));
    try {
      parts=(await extractText(pdf,{mergePages:false})).text;
      unit="page";
      if(parts.some(p=>!p.trim())) throw new ReviewError("PDF includes a blank or unreadable page. Check the complete source.");
    } finally {await pdf.loadingTask.destroy();}
  } else if(/\.docx$/i.test(file.name)){
    const parsed=await mammoth.extractRawText({buffer});
    if(parsed.messages.some(m=>m.type==="error")) throw new ReviewError("Unable to read all Word content.");
    parts=parsed.value.trimEnd().split(/\n\n/);
    unit="paragraph";
  } else if(/\.(txt|md)$/i.test(file.name)){
    parts=new TextDecoder("utf-8",{fatal:true}).decode(buffer).split(/\r\n?|\n/);
    unit="line";
  } else throw new ReviewError("Choose PDF, DOCX, UTF-8 TXT or MD.");
  if(!parts.some(p=>p.trim()) || parts.some(p=>p.includes("\0"))) throw new ReviewError("No usable text found.");
  return sourceSchema.parse({...metadata as object,name:file.name,digest,parts,unit});
}
