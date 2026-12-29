import { z } from "zod";

// Offline W2.1 prototype. Source references and explicit replacements are
// supplied by a reviewer. A matching section number alone never links files.
const key = z.string().trim().min(1);
const citation = z.strictObject({
  file:key, page:z.int().positive(), number:key, quote:key,
});
const clause = z.strictObject({
  id:key, source:citation, replaces:key.optional(),
  consequence:z.enum(["scoring","rejection","unspecified"]),
  workstreams:z.array(key).min(1),
});
export type Clause = z.infer<typeof clause>;

export function traceRequirements(pages: ReadonlyMap<string, readonly string[]>, input: readonly Clause[]) {
  const history = new Map<string,Clause>();
  const current = new Map<string,Clause>();
  const changes: {previous:string; replacement:string; review:string[]}[] = [];
  for (const row of z.array(clause).parse(input)) {
    const {file,page,quote} = row.source;
    const text = pages.get(file)?.[page-1];
    if (!text || !text.includes(quote)) throw Error("Passage missing from cited page");
    if (history.has(row.id)) throw Error("Duplicate requirement ID");
    if (row.replaces) {
      const prior = current.get(row.replaces);
      if (!prior) throw Error("Review conflicting or missing replacement target");
      current.delete(prior.id);
      changes.push({previous:prior.id,replacement:row.id,
        review:[...new Set([...prior.workstreams,...row.workstreams])]});
    }
    history.set(row.id,row);
    current.set(row.id,row);
  }
  return {history,current,changes};
}
