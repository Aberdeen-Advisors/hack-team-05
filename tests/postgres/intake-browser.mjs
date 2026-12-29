import {build} from "esbuild";
import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");

export async function intakeBrowser(handler,id,link=false){
  const bundle=await build({stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
    import {createRoot} from "react-dom/client";
    import {Intake} from "./components/intake";
    createRoot(document.querySelector("main")).render(<Intake id="${id}"/>);
  `},bundle:true,write:false,jsx:"automatic",platform:"browser"});
  const browser=await chromium.launch({channel:"msedge",headless:true});
  try{
    const page=await browser.newPage({offline:true});
    page.setDefaultTimeout(6000);
    page.on("pageerror",e=>console.error(e.message));
    await page.route("**/*",async route=>{
      const request=route.request();
      if(request.url()==="https://fixture.test/") return route.fulfill({contentType:"text/html",body:"<main></main>"});
      if(!["intake","evidence"].some(name=>request.url().split("?")[0]==="https://fixture.test/api/pursuit/"+id+"/"+name)) return route.abort();
      const res=await handler(new Request(request.url(),{method:request.method(),headers:request.headers(),
        body:request.postDataBuffer()??undefined}));
      return route.fulfill({status:res.status,contentType:"application/json",body:await res.text()});
    });
    async function open(){
      await page.goto("https://fixture.test/");
      await page.addScriptTag({content:bundle.outputFiles[0].text});
      await page.getByText("Open register").click();
    }
    await open();
    if(link){
      await page.getByText("Search evidence",{exact:true}).click();
      await page.getByRole("button",{name:/Open SYN-01/}).click();
      const button=page.getByRole("button",{name:"Link to R1",exact:true});
      await button.waitFor();
      assert.ok(await button.isDisabled());
      await page.getByLabel("Decision rationale").fill("Same scale and timing");
      await button.click();
      await page.getByText(/Linked to R1/).waitFor();
      await page.getByText(/Internal support · SYN-01/).waitFor();
      await open();
      await page.getByText(/Approved register · version 3/).waitFor();
      await page.getByText(/Internal support · SYN-01/).waitFor();
      assert.equal(await page.getByText(/Follow-up items/).count(),0);
      return;
    }
    await page.locator("input[type=file]").setInputFiles(["8(a) Lower score","2 Updated scoring"].map((s,i)=>({
      name:i?"Change.txt":"RFP.txt",mimeType:"text/plain",buffer:Buffer.from(s)})));
    const field=n=>page.locator('[name="'+n+'"]');
    for(const i of [0,1]){
      await field("edition"+i).fill("v1");
      await field("priority"+i).fill(String(i+1));
      await field("restrictions"+i).fill("Synthetic only");
    }
    await field("kind1").selectOption("Addendum");
    await page.getByText("Register files").click();
    await page.getByText(/Version 1 · 2 files/).waitFor();
    await page.getByText("Review passage").first().click();
    assert.equal(await field("number").inputValue(),"8(a)");
    assert.equal(await field("consequence").inputValue(),"Scoring");
    await field("workstream").fill("Operations");
    await field("consequence").selectOption("Scoring");
    await page.getByText("Save entry").click();
    await page.getByText(/Version 2 · 2 files/).waitFor();
    await page.getByText("Review passage").click();
    await page.getByLabel("Apply passage to").selectOption("R1");
    assert.equal(await field("number").inputValue(),"2");
    await field("reason").fill("Buyer clarification");
    await field("workstream").fill("Delivery");
    await page.getByText("Save revision").click();
    await page.getByText(/Version 3 · 2 files · 1 entry · 1 to review/).waitFor();
    await open();
    await page.getByText("Revision history and affected work").click();
    assert.match(await page.locator("article").first().innerText(),/Delivery, Operations/);
    assert.match(await page.locator("article").last().innerText(),/8\(a\) Lower score/);
  }finally{await browser.close();}
}
