import { test } from "node:test";
import assert from "node:assert/strict";
import { Document,Paragraph,Packer } from "docx";
import { extractSource } from "./files";
import { emptyRegister,revise,type Entry,type Source } from "./register";

const meta={edition:"1",kind:"RFP" as const,priority:1,restrictions:"Synthetic only"};
const base:Source={...meta,name:"A.txt",unit:"line",digest:"a".repeat(64),parts:["8(a) Submit report","Plan","Review"]};
const add:Source={...base,kind:"Addendum",priority:2,name:"B.txt",digest:"b".repeat(64),parts:["2 Submit weekly report"]};
const initial=revise(emptyRegister(),{type:"files",files:[base,add]});
const entry:Entry={type:"entry",target:"",source:base.digest,location:1,number:"8(a)",quote:base.parts[0],
  category:"Contractual deliverable",consequence:"Unspecified",mandatory:"Yes",workstream:"Reporting",owner:"",
  deadline:"",format:"",word:"",slide:"",evidence:"",coverage:"Gap",depends:[],reason:""};
const one=revise(initial,entry);
const replacement:Entry={...entry,target:"R1",number:"2",source:add.digest,quote:add.parts[0],
  workstream:"Operations",reason:"Higher priority amendment"};

test("stable IDs, transitive review, original wording and unrelated work",()=>{
  let state=one;
  for(const [name,dependency] of [["Draft","R1"],["Signoff","R2"],["Other",""]]){
    state=revise(state,{...entry,number:"",category:"Activity",workstream:name,location:2,quote:"Plan",
      depends:dependency?[dependency]:[]});
  }
  assert.throws(()=>revise(state,{...replacement,depends:["R3"]}),/circular/);
  const updated=revise(state,replacement);
  assert.deepEqual(updated.rows.map(r=>r.needsReview),[true,true,true,false]);
  assert.deepEqual(updated.history.at(-1)?.streams,["Operations","Reporting","Draft","Signoff"]);
  assert.equal(updated.history[0].row.quote,base.parts[0]);
  assert.equal(updated.rows[0].id,"R1");
  assert.equal(updated.rows[0].revision,2);
  assert.throws(()=>revise(updated,{...entry,target:"R1",reason:"Old submission"}),/precedence/);

});

test("missing targets, repeated IDs, false coverage and invalid citations are blocked",()=>{
  assert.throws(()=>revise(one,entry),/Repeated/);
  assert.throws(()=>revise(one,{...entry,target:"R9"}),/Missing/);
  assert.throws(()=>revise(one,{...replacement,category:"Activity"}),/deliverable/);
  assert.throws(()=>revise(one,{...replacement,coverage:"Covered"}),/evidence/);
  assert.throws(()=>revise(one,{...replacement,number:"12"}),/Original ID/);
  assert.throws(()=>revise(one,{...replacement,quote:"Automatic rejection"}),/Quote/);
  assert.throws(()=>revise(one,{type:"files",files:[base]}),/already/);
  assert.throws(()=>revise(one,{type:"files",files:[{...base,digest:"c".repeat(64)}]}),/version/);
  const tie={...base,name:"C.txt",digest:"d".repeat(64)};
  const tied=revise(one,{type:"files",files:[tie]});
  assert.throws(()=>revise(tied,{...entry,source:tie.digest,target:"R1",reason:"Same priority"}),/precedence/);
});

test("preserve text line breaks and Word paragraph locations, reject empty and unsupported files",async()=>{
  const text=await extractSource(new File(["First\r\n\r\nThird"],"source.md"),meta);
  assert.equal(text.parts[2],"Third");
  const doc=new Document({sections:[{children:[new Paragraph("First"),new Paragraph("Second")]}]});
  const file=new File([new Uint8Array(await Packer.toBuffer(doc))],"source.docx");
  const word=await extractSource(file,meta);
  assert.equal(word.unit,"paragraph");
  assert.equal(word.parts[1],"Second");
  await assert.rejects(extractSource(new File(["  "],"empty.txt"),meta),/usable/);
  await assert.rejects(extractSource(new File(["data"],"other.xls"),meta),/Choose/);
});

test("PDF citations refer to individual pages",async()=>{
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>",
    ...[5,6].map(n=>" << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 7 0 R >> >> /Contents "+n+" 0 R >>"),
    ...["First","Second"].map(t=>{
      const s="BT /F1 12 Tf 10 100 Td ("+t+") Tj ET\n";
      return "<< /Length "+s.length+" >>\nstream\n"+s+"endstream";
    }),"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let pdf="%PDF-1.4\n",xref="xref\n0 8\n0000000000 65535 f \n";
  objects.forEach((o,i)=>{
    xref+=String(pdf.length).padStart(10,"0")+" 00000 n \n";
    pdf+=(i+1)+" 0 obj\n"+o+"\nendobj\n";
  });
  pdf+=xref+"trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n"+pdf.length+"\n%%EOF";
  const source=await extractSource(new File([pdf],"source.pdf"),meta);
  assert.equal(source.unit,"page");
  assert.deepEqual(source.parts.map(p=>p.trim()),["First","Second"]);
});
