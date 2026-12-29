import {build} from "esbuild";
import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");

export async function exerciseQualification(id,handler,asReviewer){
  const bundle=await build({stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
    import {createRoot} from "react-dom/client";
    import {useState} from "react";
    import {Guide} from "./components/guide";
    import {Qualification} from "./components/qualification";
    function App(){
      const [overview,show]=useState(true);
      return <><button onClick={()=>show(true)}>Overview</button>
        {overview && <Guide id="${id}" open={to=>show(to!=="Qualification")}/>}
        <Qualification id="${id}" overview={overview} onEdit={()=>show(false)}/></>;
    }
    createRoot(document.querySelector("main")).render(<App/>);
  `},bundle:true,write:false,jsx:"automatic",platform:"browser"});
  const browser=await chromium.launch({channel:"msedge",headless:true});
  try{
    const context=await browser.newContext({offline:true});
    await context.route("**/*",async route=>{
      const r=route.request();
      if(r.url()==="https://fixture.test/")return route.fulfill({contentType:"text/html",body:"<main></main>"});
      if(!["guide","qualification"].some(path=>r.url()==="https://fixture.test/api/pursuit/"+id+"/"+path))return route.abort();
      const res=await handler(new Request(r.url(),{method:r.method(),headers:r.headers(),body:r.postDataBuffer()??undefined}));
      await route.fulfill({status:res.status,contentType:"application/json",body:await res.text()});
    });
    context.setDefaultTimeout(8000);
    async function load(){
      const page=await context.newPage();
      await page.goto("https://fixture.test/");
      await page.addScriptTag({content:bundle.outputFiles[0].text});
      await page.getByText(/Qualification ·/).waitFor();
      return page;
    }
    const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
    const fill=(p,name,text)=>p.getByLabel(name,{exact:true}).fill(text);
    const a=await load();
    await a.getByText("Assess eligibility and record a decision").waitFor();
    await click(a,"Open Qualification");
    await fill(a,"Workstream 1","Store controls");
    await a.getByLabel("Role 1",{exact:true}).selectOption("Aberdeen");
    await click(a,"Decision");
    for(const [name,value] of [["Strongest reason to win","Controls expertise"],["Biggest risk","Approval timing"],
      ["Conditions to resolve","Confirm feasibility"],["Responsible lead","Pilot lead"],["Review by","2027-02-11"],
      ["Decision rationale","Rationale one"]])await fill(a,name,value);
    await click(a,"Record decision");
    await a.getByText("Saved revision 1.").waitFor();
    const b=await load();
    await b.getByText("Rationale one",{exact:true}).first().waitFor();
    await b.getByText("Confirm feasibility",{exact:true}).waitFor();
    const panel=await b.locator('section[aria-label="Pursuit guidance"]').innerText();
    assert.match(panel,/Pilot lead/);
    assert.match(panel,/2027-02-11/);
    await click(b,"Review qualification");await click(b,"Decision");
    await fill(b,"Decision rationale","Second tab rationale");
    await fill(a,"Decision rationale","First tab rationale");
    await click(a,"Record decision");
    await a.getByText("Saved revision 2.").waitFor();
    await click(b,"Record decision");
    await click(b,"Load latest and keep draft");
    await b.getByText(/Compare the saved history/).waitFor();
    assert.equal(await b.getByLabel("Decision rationale").inputValue(),"Second tab rationale");
    await click(b,"Rebase draft on latest revision");
    await fill(b,"Decision rationale","Compared both revisions");
    await click(b,"Record decision");
    await b.getByText("Saved revision 3.").waitFor();
    await b.getByText(/Revision 1 ·/).click();
    await click(b,"Use revision 1 as draft");
    await fill(b,"Decision rationale","Restored after review");
    await click(b,"Record decision");
    await b.getByText("Saved revision 4.").waitFor();
    await a.close();await b.close();
    asReviewer();
    const c=await load();
    await c.getByText(/Unable to verify readiness/).waitFor();
    await c.getByText(/Only the pursuit owner/).waitFor();
    assert.equal(await c.getByRole("button",{name:"Record decision"}).count(),0);
    await c.getByText(/Decision history · 4/).waitFor();
  }finally{await browser.close();}
}
