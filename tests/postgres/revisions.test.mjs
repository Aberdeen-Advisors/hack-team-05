import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";

const { chromium } = createRequire(import.meta.url)("playwright");

test("editor sends displayed revisions, advances after save and retains a conflicting draft", async t => {
  const bundle = await build({
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import { createRoot } from "react-dom/client";
      import { EditingProvider, useEditing } from "./lib/editing/context";
      function Form() {
        const { updateEngine, edits, saveState } = useEditing();
        return <>
          <button onClick={() => updateEngine("design", { approach: "Draft" })}>Save</button>
          <output>{saveState} {edits.design?.approach}</output>
        </>;
      }
      createRoot(document.querySelector("main")).render(
        <EditingProvider pursuitId="fixture" revisions={{design: 8}} streamedResults={{design:{approach:"Old"}}}>
          <Form/>
        </EditingProvider>);
    ` }, bundle: true, write: false, jsx: "automatic", platform: "browser",
  });
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(4000);
  await page.setContent("<main></main>");
  await page.evaluate(() => {
    window.calls = [];
    window.fetch = async (_, options) => {
      window.calls.push(JSON.parse(options.body));
      return window.calls.length === 1 ? Response.json({ ok: true, revision: 9 })
        : Response.json({ ok: false, currentRevision: 10, revision: 11 }, { status: 409 });
    };
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.locator("button").click();
  await page.getByText("saving Draft").waitFor({timeout: 500});
  await page.getByText("saved Draft").waitFor();
  assert.equal(await page.evaluate(() => window.calls[0].baseRevision), 8);
  await page.locator("button").click();
  await page.getByText("error Draft").waitFor();
  assert.equal(await page.evaluate(() => window.calls[1].baseRevision), 9);
});

test("history shows changed fields and explicitly merges a retained proposal against the displayed head", async t => {
  const bundle = await build({
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import { createRoot } from "react-dom/client";
      import { RevisionHistory } from "./components/revision-history";
      createRoot(document.querySelector("main")).render(
        <RevisionHistory id="fixture" engine="design" canEdit={true}
          onApply={(revision, content) => window.applied = {revision, content}}/>);
    ` }, bundle: true, write: false, jsx: "automatic", platform: "browser",
  });
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(4000);
  await page.setContent("<main></main>");
  await page.evaluate(() => {
    window.fetch = async (_, options) => {
      if (options?.body) {
        window.command = JSON.parse(options.body);
        return Response.json({ ok: true, revision: 5 });
      }
      return Response.json({ currentRevision: 3, history: [
        { revision: 4, accepted: false, content: { approach: "Proposal", staffing: "Same" } },
        { revision: 3, accepted: true, content: { approach: "Current", staffing: "Same" } },
      ] });
    };
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.getByText("Revision history").click();
  await page.getByText("Proposal", { exact: true }).waitFor();
  await page.getByText("Current", { exact: true }).waitFor();
  assert.equal(await page.getByText("Same", { exact: true }).count(),0);
  await page.getByLabel("Use selected approach").check();
  await page.getByText("Save merge").click();
  await page.waitForFunction(() => !!window.applied);
  assert.deepEqual(await page.evaluate(() => window.command), { action:"merge", engine:"design",
    sourceRevision:4, baseRevision:3, result:{ approach:"Proposal", staffing:"Same" } });
  assert.equal(await page.evaluate(() => window.applied.revision),5);
});

test("workspace keeps masking independent of PostgreSQL draft permissions", async t => {
  const bundle = await build({
    stdin: { loader:"tsx", resolveDir:process.cwd(), contents: `
      import { createRoot } from "react-dom/client";
      import { Workspace } from "./components/workspace";
      const root = createRoot(document.querySelector("main"));
      window.display = role => root.render(<Workspace
        pursuit={{ id:"fixture", opportunityName:"Cascadia ERP", clientName:"Cascadia",
          rfp:{ fileName:"fixture.txt", fullText:"sample", charCount:6, jurisdiction:"private" } }}
        access={role ? {role, sections:[]} : undefined} />);
      window.display("reviewer");
    ` }, bundle:true, write:false, jsx:"automatic", platform:"browser",
    define: { "process.env.NEXT_PUBLIC_SOURCE_NAMES": "undefined" },
  });
  const browser = await chromium.launch({ channel:"msedge", headless:true });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline:true });
  page.setDefaultTimeout(5000);
  await page.setContent("<main></main>");
  await page.evaluate(() => {
    const results = { understand:{clientDescriptor:"Cascadia"}, strategize:{}, match:{}, design:{}, create:{} };
    window.EventSource = class {
      constructor() {
        queueMicrotask(() => {
          const send = event => this.onmessage({data:JSON.stringify(event)});
          for (const [engine,result] of Object.entries(results))
            send({type:"engine.done",engine,result,revision:1,stats:{cost:0.1,model:"fixture",started:1,elapsedMs:1,missing:true}});
          send({type:"run.done"});
        });
      }
      close() {}
    };
    window.calls = [];
    window.fetch = async (url,options) => {
      if (url.endsWith("/results")) return Response.json({version:"saved",results});
      window.calls.push(JSON.parse(options.body));
      return new Response("file");
    };
    HTMLAnchorElement.prototype.click = () => {};
  });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const word = page.getByRole("button",{name:"Export Word"});
  await page.getByText(/0.500 estimated for saved stages/).waitFor();
  assert.ok(await word.isDisabled());
  await page.evaluate(() => window.display("contributor"));
  await word.click();
  await page.getByLabel(/Mask the current buyer/).check();
  await page.getByLabel(/Also mask short names/).fill("Driftline");
  await page.getByRole("button",{name:"Export Deck"}).click();
  await page.waitForFunction(() => window.calls.length === 2);
  assert.deepEqual(await page.evaluate(() => window.calls), [
    {pursuitId:"fixture",version:"saved",mode:"internal",maskBuyer:false,aliases:""},
    {pursuitId:"fixture",version:"saved",mode:"internal",maskBuyer:true,aliases:"Driftline"},
  ]);
});

test("owner sees durable progress, survives a lost response and resumes only missing stages", async t => {
  const bundle = await build({
    stdin: { loader:"tsx", resolveDir:process.cwd(), contents: `
      import { createRoot } from "react-dom/client";
      import { Workspace } from "./components/workspace";
      const root = createRoot(document.querySelector("main"));
      window.display = key => root.render(<Workspace key={key}
        pursuit={{ id:"fixture", opportunityName:"Cascadia ERP", clientName:"Cascadia",
          rfp:{ fileName:"fixture.txt", fullText:"sample", charCount:6, jurisdiction:"private" } }}
        access={{role:"owner",sections:[]}} />);
      window.display(1);
    ` }, bundle:true, write:false, jsx:"automatic", platform:"browser",
    define:{ "process.env.NEXT_PUBLIC_SOURCE_NAMES":"undefined" },
  });
  const browser = await chromium.launch({ channel:"msedge", headless:true });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline:true });
  page.setDefaultTimeout(8000);
  await page.setContent("<main></main>");
  await page.evaluate(() => {
    const stages = ["understand","strategize","match","design","create"];
    const saved = { version:"empty", runId:null, revisions:{}, results:{runDone:false} };
    window.calls = [];
    window.confirm = () => true;
    window.EventSource = class {
      constructor() {
        const replay = () => {
          const send = event => this.onmessage({data:JSON.stringify(event)});
          for (const engine of stages) if (saved.results[engine]) {
            send({type:"engine.done",engine,result:saved.results[engine],revision:1});
          }
          send({type:saved.results.runDone ? "run.done" : "run.paused",version:saved.version,runId:saved.runId});
        };
        if (saved.runId) window.replay = replay;
        else queueMicrotask(replay);
      }
      close() {}
    };
    window.fetch = async (url,opts) => {
      if (url.endsWith("/results")) return Response.json(saved);
      const body = JSON.parse(opts.body);
      if (body.version !== saved.version) throw Error("Stale");
      window.calls.push(body.kind);
      if (body.kind === "start") {
        saved.version = "v0";
        saved.runId = "one";
      } else {
        const index = Object.keys(saved.revisions).length;
        if (index === 1) await new Promise(resolve => {window.release = resolve;});
        const stage = stages[index];
        saved.revisions[stage] = 1;
        saved.results[stage] = index === 0 ? { clientDescriptor:"Cascadia" } : {};
        saved.results.runDone = index === 4;
        saved.version = "v" + (index + 1);
        if (index === 1) throw Error("Response lost after commit");
      }
      return Response.json(saved);
    };
  });
  await page.addScriptTag({ content:bundle.outputFiles[0].text });
  await page.getByRole("button",{name:"Start new analysis"}).click();
  await page.getByText("1/5 saved · Running Strategize…").waitFor();
  assert.ok(await page.getByRole("button",{name:"Analyzing…"}).isDisabled());
  assert.ok(await page.getByRole("button",{name:"Export Word"}).isDisabled());
  await page.evaluate(() => window.release());
  await page.getByText(/Analysis paused/).waitFor();
  await page.getByText(/2\/5 stages complete/).waitFor();
  await page.evaluate(() => window.display(2));
  await page.waitForFunction(() => typeof window.replay === "function");
  await page.getByText("Loading saved progress…").waitFor();
  assert.equal(await page.getByText(/0\/5 stages complete/).count(),0);
  await page.evaluate(() => window.replay());
  const resume = page.getByRole("button",{name:"Resume analysis"});
  await page.getByText(/Saved stages loaded/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.calls),["start","step","step"]);
  await resume.click();
  await page.getByText("All 5 stages saved.").waitFor();
  assert.deepEqual(await page.evaluate(() => window.calls),["start",...Array(5).fill("step")]);
  assert.ok(await page.getByRole("button",{name:"Export Word"}).isEnabled());
  await page.evaluate(() => { delete window.replay; window.display(3); });
  await page.getByText("Loading saved progress…").waitFor();
  assert.equal(await page.getByText(/0\/5 stages complete/).count(),0);
  await page.waitForFunction(() => typeof window.replay === "function");
  await page.evaluate(() => window.replay());
  await page.getByText(/5\/5 stages complete/).waitFor();
  assert.equal(await page.evaluate(() => window.calls.length),6);
});

test("offline job panel resumes by GET, pauses for approval and supports cancel",async t=>{
  const bundle = await build({
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {LocalJobs} from "./components/local-jobs";
      const root=createRoot(document.querySelector("main"));
      window.mount=n=>root.render(<LocalJobs key={n} id="fixture">
        {(version,locked)=><output>{version} {locked?"locked":"ready"}</output>}
      </LocalJobs>);
      window.mount(1);
    `},bundle:true,write:false,jsx:"automatic",platform:"browser",
  });
  const browser=await chromium.launch({channel:"msedge",headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({offline:true});
  page.setDefaultTimeout(5000);
  await page.setContent("<main></main>");
  await page.evaluate(()=>{
    window.confirm=()=>true;
    Object.defineProperty(crypto,"randomUUID",{value:()=>"test-id"});
    window.calls=[];
    let state="idle";
    window.fetch=async (_,opts)=>{
      if(opts.method==="POST"){
        const {kind}=JSON.parse(opts.body);
        window.calls.push(kind);
        state=kind==="start"?"queued":kind==="approve"?"completed":"canceled";
      } else if(state==="queued" && window.calls.length===1) state="review";
      return Response.json({state,version:state,run:"test",unknown:0,attempts:[],
        saved:state==="review"?3:state==="completed"?5:0});
    };
  });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const click=name=>page.getByRole("button",{name}).click();
  await click("Start local rehearsal");
  await page.getByText("review locked").waitFor();
  await page.evaluate(()=>window.mount(2));
  await click("Approve strategy and continue");
  await page.getByText("completed ready").waitFor();
  await click("Start local rehearsal");
  await click("Cancel run");
  await page.getByText("canceled ready").waitFor();
  assert.deepEqual(await page.evaluate(()=>window.calls),["start","approve","start","cancel"]);
});
