// After an edition is published and saved: is anything a reader would notice missing? The
// workflow runs this last and fails the run when so, because GitHub emails about failed runs. The
// markets board was once empty for a fortnight with nothing but a log line to say so.
//   node pipeline/health.ts [edition file]
import fs from "node:fs";
import path from "node:path";
import type { Edition } from "../site/types.ts";
import { readJson } from "./util.ts";

const EXPECTED_QUOTES = ["sensex", "nifty50", "sp500", "nasdaq", "usdinr", "gold", "bitcoin"];

/** Plain sentences, one for each thing missing; empty when the edition is whole. */
export function problemsIn(ed: Pick<Edition, "panels" | "stories" | "date">): string[] {
  const out: string[] = [];
  const quotes = new Set((ed.panels?.markets?.quotes ?? []).map((q) => q.id));
  const missing = EXPECTED_QUOTES.filter((id) => !quotes.has(id));
  if (missing.length) out.push(`Markets board is missing ${missing.join(", ")}: every source for them failed (pipeline/panels/markets.ts)`);
  if (!ed.panels?.weather?.cities.length) out.push("Weather panel is missing");
  if (!ed.stories.some((s) => s.section === "startups") && !ed.panels?.startups) out.push("Startups & Deals section is empty: check its feeds (config/sources.ts)");
  return out;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../data/editions");
  const file = process.argv[2] ?? path.join(dir, fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().at(-1)!);
  const ed = readJson<Edition>(file);
  const problems = ed ? problemsIn(ed) : [`cannot read ${file}`];
  for (const p of problems) console.log(`::error::${p}`);
  if (problems.length) process.exitCode = 1;
  else console.log("Nothing missing.");
}
