import assert from "node:assert/strict";
import test from "node:test";
import { findDateProblems, findClaimProblems } from "../pipeline/style.ts";

test("relative months and weeks are flagged; dates and quotes are not", () => {
  assert.equal(findDateProblems("The RBI raised the repo rate by 25 basis points last month.").length, 1);
  assert.equal(findDateProblems("Talks resumed earlier this month and end next week.").length, 1);
  assert.match(findDateProblems("It fell last week.")[0], /last week/);
  assert.deepEqual(findDateProblems("The RBI raised the repo rate on October 7."), []);
  assert.deepEqual(findDateProblems('He said "last month was hard" on Monday.'), []);
  assert.deepEqual(findDateProblems("The bank will decide this week."), []); // "this week" names the edition's own week
});

const SRC = [
  "Duterte, 81, is the first former Asian head of state to stand trial at the ICC. The trial opened on Monday.",
  "WTI lost 21% in November, its biggest monthly fall since March 2020. The Nifty closed at its highest level since January 6.",
  "Ali became the first Pakistani astronaut to travel to a space station.",
];

test("a first claim that drops the source's qualifier is flagged", () => {
  const p = findClaimProblems("The trial is the first of a former head of state or government at the court.", SRC);
  assert.equal(p.length, 1);
  assert.match(p[0], /asian/i);
});

test("a first claim no source makes is flagged", () => {
  const p = findClaimProblems("It is the first time an Indian court has fined a minister.", SRC);
  assert.equal(p.length, 1);
  assert.match(p[0], /no source/);
});

test("claims the sources make, in other words, pass", () => {
  assert.deepEqual(findClaimProblems("Duterte is the first former Asian head of state to stand trial at the court.", SRC), []);
  assert.deepEqual(findClaimProblems("WTI fell nearly 21%, its biggest monthly fall since March 2020.", SRC), []);
  assert.deepEqual(findClaimProblems("Ali is also the first Pakistani to go to an orbiting station.", SRC), []);
  assert.deepEqual(findClaimProblems("The Nifty ended at its highest level since January 6.", SRC), []);
});

test("ordinal uses of first and quoted claims are not checked", () => {
  assert.deepEqual(findClaimProblems("The first day of the session ended at 1 am.", SRC), []);
  assert.deepEqual(findClaimProblems('Shah called it "the first such reform in history".', SRC), []);
});

import { agencyPhoto, isJunkImage } from "../pipeline/images.ts";

test("agency pictures are spotted in the address or the page's credits", () => {
  const c = (url: string, credits?: string) => ({ url, outlet: "X", sourceUrl: "https://x.in/a", from: "og" as const, credits });
  assert.ok(agencyPhoto(c("https://img.x.in/2026/11/GettyImages-2231.jpg")));
  assert.ok(agencyPhoto(c("https://img.x.in/2026/11/a.jpg", "Duterte in court. | Photo Credit: PTI")));
  assert.ok(agencyPhoto(c("https://img.x.in/2026/11/a.jpg", "File photo (Reuters)")));
  assert.ok(!agencyPhoto(c("https://img.x.in/2026/11/a.jpg", "The Supreme Court of India. | Photo Credit: Sushil Kumar Verma")));
  assert.ok(!agencyPhoto(c("https://img.x.in/2026/11/aap-rally.jpg", "AAP workers at a rally. Photo: The Hindu")));
  assert.ok(isJunkImage("https://www.thehindu.com/theme/images/og-image.png"));
});

import { fixSlate, isRepeat, normUrl, strayItems } from "../pipeline/repeats.ts";

test("repeats, a second Anthropic story and stray reports are taken out", () => {
  const item = (id: string, link: string, title = "x") => [id, { id, link, title, outlet: "X" }] as const;
  const items = new Map([item("a", "https://www.x.in/a/?utm=1"), item("b", "https://x.in/b"), item("c", "https://x.in/c"), item("d", "https://x.in/d")]) as never;
  const pick = (key: string, ids: string[], h = "Some story", section = "world") => ({ key, section, rank: 1, lead: false, workingHeadline: h, angle: "", itemIds: ids }) as never;
  const past = new Set([normUrl("https://x.in/a"), normUrl("https://x.in/b")]);
  assert.ok(isRepeat(pick("p", ["a", "b"]), items, past));
  assert.ok(!isRepeat(pick("p", ["a", "c"]), items, past));
  const res = fixSlate([pick("p1", ["a", "b"]), pick("p2", ["c"], "Anthropic raises money"), pick("p3", ["d"], "Anthropic delays model")], [pick("r1", ["d"], "Reserve story")], items, past);
  assert.deepEqual(res.picks.map((p: { key: string }) => p.key), ["r1", "p2"]);
  assert.equal(res.notes.length, 2);

  const its = new Map([
    ["s0", { id: "s0", link: "", title: "Telangana High Court dismisses two PILs on liquor shops", outlet: "X" }],
    ["s1", { id: "s1", link: "", title: "Madras High Court Dismisses CM Vijay's Plea To Reject Election Petition, Says Allegations Need Trial", outlet: "Y" }],
    ["s2", { id: "s2", link: "", title: "Riveting political theatre on the cards as Telangana PIL heard", outlet: "Z" }],
  ]) as never;
  const story = { headline: "Telangana High Court dismisses two PILs on liquor shops", text: "The Telangana High Court dismissed two public interest litigations on liquor shops near schools on Friday." };
  const pages: Record<string, string> = { s1: "The Madras High Court on Friday dismissed Chief Minister Vijay's plea in the election petition case.", s2: "The Telangana High Court heard the PILs on liquor shops." };
  assert.deepEqual(strayItems(pick("t", ["s0", "s1", "s2"]), its, story, (id) => pages[id]), ["s1"]);
});

import { findNumberProblems, findStockLines, findWeekdayProblems } from "../pipeline/style.ts";

test("figures must come from the sources; weekdays must match dates; stock lines are caught", () => {
  const given = ["The lake held 699 mcft against a capacity of 1,465 mcft. GDP grew 7.9% in 2026-27."];
  assert.deepEqual(findNumberProblems("The lake held 699 mcft of its 1465 mcft capacity; GDP grew 7.9% in 2026.", given), []);
  assert.match(findNumberProblems("The lake was 47.7% full.", given)[0], /47\.7/);
  assert.deepEqual(findNumberProblems("Three people and 12 goats died.", given), []);
  assert.equal(findWeekdayProblems("The meeting was held on Sunday, November 28.", "2026-11-30").length, 1);
  assert.deepEqual(findWeekdayProblems("The meeting was held on Saturday, November 28.", "2026-11-30"), []);
  assert.deepEqual(findWeekdayProblems("It ends on Thursday (December 3).", "2026-12-01"), []);
  assert.equal(findStockLines(["Lede.", "The change matters to the team's fans because…"]).length, 1);
  assert.deepEqual(findStockLines(["Lede.", "Fans of the team will have to wait until March."]), []);
});

test("days in dates may be worked out", () => {
  assert.deepEqual(findNumberProblems("The vote is on December 1; the debate began on 30 November.", ["The vote is on Tuesday."]), []);
});

import { checkedChart } from "../pipeline/style.ts";

test("a chart is kept only when every value is a figure the sources print", () => {
  const given = ["Growth was 7.9% in July-September, 7.8% in April-June and 7.4% in January-March. A year earlier it was 8.2%."];
  const chart = { title: "GDP growth", unit: "%", kind: "time", note: "NSO", points: [{ label: "Jan–Mar", value: 7.4 }, { label: "Apr–Jun", value: 7.8 }, { label: "Jul–Sep", value: 7.9 }] };
  assert.ok(checkedChart(chart, given));
  assert.equal(checkedChart({ ...chart, points: [...chart.points.slice(0, 2), { label: "Jul–Sep", value: 8 }] }, given), undefined);
  assert.equal(checkedChart({ ...chart, points: chart.points.slice(0, 2) }, given), undefined);
  assert.equal(checkedChart({ ...chart, title: "" }, given), undefined);
});

test("an evening edition counts that morning's reports as already run; a morning one doesn't count its own", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { pastSourceUrls } = await import("../pipeline/repeats.ts");
  const { pastStories } = await import("../pipeline/context.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editions-"));
  const save = (id: string, url: string) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ stories: [{ headline: id, sources: [{ url }] }] }));
  save("2026-12-27-am", "https://a.in/yesterday");
  save("2026-12-28-am", "https://a.in/morning");
  save("2026-12-28-pm", "https://a.in/evening");
  assert.deepEqual([...pastSourceUrls(dir, "2026-12-28-pm")].sort(), ["a.in/morning", "a.in/yesterday"]);
  assert.deepEqual([...pastSourceUrls(dir, "2026-12-28-am")], ["a.in/yesterday"]);
  assert.deepEqual(pastStories(dir, "2026-12-29-am").map((s) => s.headline), ["2026-12-28-pm", "2026-12-28-am", "2026-12-27-am"]);
  fs.rmSync(dir, { recursive: true });
});
