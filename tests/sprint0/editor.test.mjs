import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { before, after, test } from "node:test";
import { build } from "esbuild";

const { chromium } = createRequire(import.meta.url)("playwright");
let browser;
let bundle;

before(async () => {
  const result = await build({
    stdin: {
      loader: "tsx", resolveDir: process.cwd(),
      contents: `
        import { useLayoutEffect, useState } from "react";
        import { createRoot } from "react-dom/client";
        import { EditingProvider, useEditing } from "./lib/editing/context";
        import { Editable, EditableParagraph } from "./components/editable";

        function Harness() {
          const { setEditMode } = useEditing();
          const [value, setValue] = useState("Initial");
          const Editor = window.multiline ? EditableParagraph : Editable;
          // Observe the committed field when a new value arrives, before paint.
          useLayoutEffect(() => {
            window.committed = document.querySelector("input,textarea")?.value;
          }, [value]);
          window.replaceValue = setValue;
          return <>
            <button onClick={() => setEditMode(true)}>Edit</button>
            <Editor value={value} onChange={text => {
              window.saves.push(text);
              setValue(text);
            }} />
          </>;
        }
        window.saves = [];
        createRoot(document.getElementById("root")).render(
          <EditingProvider pursuitId="synthetic" streamedResults={{}}><Harness /></EditingProvider>
        );
      `,
    },
    bundle: true, write: false, jsx: "automatic", platform: "browser",
  });
  bundle = result.outputFiles[0].text;
  browser = await chromium.launch({ channel: process.env.EDITOR_BROWSER || "msedge", headless: true });
});

after(async () => { await browser?.close(); });

for (const selector of ["input", "textarea"]) {
  test(selector + " saves changes on blur and commits external values immediately", async t => {
    const page = await browser.newPage({ offline: true });
    t.after(() => page.close());
    await page.setContent('<main id="root"></main>');
    await page.evaluate(flag => { window.multiline = flag; }, selector === "textarea");
    await page.addScriptTag({ content: bundle });
    await page.getByText("Edit", { exact: true }).click();
    const field = page.locator(selector);
    assert.equal(await field.inputValue(), "Initial");
    const draft = selector === "input" ? "Draft" : "Draft\nSecond line";
    await field.fill(draft);
    assert.deepEqual(await page.evaluate(() => window.saves), []);
    await field.blur();
    await field.focus();
    await field.blur();
    assert.deepEqual(await page.evaluate(() => window.saves), [draft]);
    await page.evaluate(() => window.replaceValue("New upstream text"));
    await page.waitForFunction(() => document.querySelector("input,textarea").value === "New upstream text");
    assert.equal(await page.evaluate(() => window.committed), "New upstream text");
    assert.deepEqual(await page.evaluate(() => window.saves), [draft]);
  });
}
