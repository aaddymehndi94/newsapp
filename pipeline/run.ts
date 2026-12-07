// Produce one Measured Edition edition end to end.
//   node pipeline/run.ts [--slot am|pm] [--date YYYY-MM-DD] [--batch] [--no-deploy] [--fresh] [--max N]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { SOURCES, canonicalOutlet, leaningFor } from "../config/sources.ts";
import { type FeedItem, gatherAll, linkRepublished } from "./feeds.ts";
import { budgetItems, windowHours } from "./budget.ts";
import { findCoverage } from "./coverage.ts";
import { type PageInfo, readPage } from "./enrich.ts";
import { type Slate, type SlatePick, CITY_SECTIONS, SECTION_IDS, SECTION_NAMES, buildEditorRequest, cleanSlate, planEdition, spreadFirstSources, unalias } from "./editor.ts";
import { type WrittenStory, buildRevisionRequest, buildWriterRequest, sourceDocs, storyCustomId, storyText } from "./writer.ts";
import { CostMeter, type JsonResult, callJson, runBatch } from "./llm.ts";
import { ABOUT_ANTHROPIC, DISCLOSURE, findAiTells, findClaimProblems, findCopyProblems, findDateProblems, findNumberProblems, findStockLines, findWeekdayProblems, readingGrade, checkedChart } from "./style.ts";
import { contextBlock, matchPast, pastStories, wikiLead } from "./context.ts";
import { fixSlate, pastSourceUrls, strayItems } from "./repeats.ts";
import { type UnderReported, underReported } from "./underreported.ts";
import { applyTranslations, isForeign, translateTitles } from "./translate.ts";
import { type FrontPlan, planFront } from "./frontpage.ts";
import { type ImageCandidate, type StoryImage, chooseOutletImage, wikimediaImage } from "./images.ts";
import { type VideoItem, gatherVideos } from "./videos.ts";
import { gatherPanels } from "./panels/index.ts";
import type { Panels } from "../site/types.ts";
import { istParts, loadDotEnv, log, mapLimit, readJson, slugify, writeJson } from "./util.ts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
process.chdir(ROOT);
loadDotEnv(path.join(ROOT, ".env"));

// ───────────── args ─────────────
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const now = new Date();
const ist = istParts(now);
// One edition a day (05:00 IST); the scheduled run starts ~90 min before. "pm" still works by hand.
const slot = (opt("slot") as "am" | "pm" | undefined) ?? (ist.hour < 14 ? "am" : "pm");
const date = opt("date") ?? ist.date;
if (slot !== "am" && slot !== "pm") throw new Error(`--slot must be am or pm, got ${slot}`);
const realDate = (d: string) => {
  const t = new Date(`${d}T12:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};
if (!realDate(date)) {
  throw new Error(`--date must be a real YYYY-MM-DD date, got ${date}`);
}
const editionId = `${date}-${slot}`;
const useBatch = flag("batch");
const build = !flag("no-build");
const deploy = build && !flag("no-deploy");
const fresh = flag("fresh");
const maxStories = Number(opt("max") ?? 0) || undefined;
const publishAt = new Date(`${date}T${slot === "am" ? "05:00" : "17:00"}:00+05:30`);
const editionLabel = `${new Date(publishAt).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}, ${slot === "am" ? "morning" : "evening"} edition`;

const WORK = path.join(ROOT, "data/work", editionId);
const EDITIONS = path.join(ROOT, "data/editions");
fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(EDITIONS, { recursive: true });

// ───────────── lock ─────────────
const LOCK = path.join(ROOT, "data/work/run.lock");
if (fs.existsSync(LOCK)) {
  const age = Date.now() - fs.statSync(LOCK).mtimeMs;
  if (age < 2 * 3600e3) {
    log(`another run holds the lock (${Math.round(age / 60000)} min old) — exiting`);
    process.exit(0);
  }
}
fs.writeFileSync(LOCK, String(process.pid));
const unlock = () => fs.rmSync(LOCK, { force: true });
process.on("exit", unlock);
process.on("SIGINT", () => process.exit(130));
process.on("SIGTERM", () => process.exit(143));

// --fresh: start this edition from scratch (no cached feeds, slate, stories, pages or pictures).
if (fresh) {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
}

const meter = new CostMeter();
const cached = <T>(name: string) => (fresh ? undefined : readJson<T>(path.join(WORK, name)));

function isMostlyLatin(s: string): boolean {
  const letters = s.replace(/[^\p{L}]/gu, "");
  if (!letters) return false;
  return (letters.match(/[A-Za-z]/g)?.length ?? 0) / letters.length > 0.8;
}

interface PastEdition {
  publishedAt?: string;
  stories: { headline: string }[];
  stats?: { gatheredAt?: string };
}

function previousEdition(): PastEdition | undefined {
  const files = fs.readdirSync(EDITIONS).filter((f) => f.endsWith(".json") && !f.startsWith(editionId)).sort();
  const last = files.at(-1);
  return last ? readJson<PastEdition>(path.join(EDITIONS, last)) : undefined;
}

function previousHeadlines(): string[] {
  return previousEdition()?.stories.map((s) => s.headline) ?? [];
}

/** Running stories of the last week, newest first: "saga-id: latest headline". */
function recentSagas(): string[] {
  const seen = new Map<string, string>();
  const files = fs.existsSync(EDITIONS) ? fs.readdirSync(EDITIONS).filter((f) => f.endsWith(".json") && f.slice(0, 10) < date).sort().reverse().slice(0, 7) : [];
  for (const f of files) {
    const ed = readJson<{ stories?: { saga?: string; headline: string }[] }>(path.join(EDITIONS, f));
    for (const st of ed?.stories ?? []) if (st.saga && !seen.has(st.saga)) seen.set(st.saga, st.headline);
  }
  return [...seen].slice(0, 40).map(([id, h]) => `${id}: ${h}`);
}

/** When the last edition read its feeds (older editions only record when they were published). */
function lastGather(): number | undefined {
  const ed = previousEdition();
  const t = Date.parse(ed?.stats?.gatheredAt ?? ed?.publishedAt ?? "");
  return Number.isFinite(t) ? t : undefined;
}

const SEARCH_ONLY = new Set(SOURCES.filter((s) => s.searchOnly).map((s) => s.id));

/** Feeds read without fetching their pages (see Source.fetchPages). */
const NO_PAGES = new Set(SOURCES.filter((s) => s.fetchPages === false).map((s) => s.id));

async function main() {
  log(`edition ${editionId} (${editionLabel}) batch=${useBatch} deploy=${deploy}`);

  // 1. Gather
  let gathered = cached<{ items: FeedItem[]; library?: FeedItem[]; stats: { feedsTried: number; feedsOk: number; itemsSeen: number; gatheredAt?: string; windowHours?: number; translated?: number; failed?: { id: string; status: number; note: string }[] } }>("items.json");
  if (!gathered) {
    const gatheredAt = new Date().toISOString();
    const hours = windowHours(lastGather());
    log(`reading feeds back ${hours} hours (to the last edition's gather)`);
    const { items, stats } = await gatherAll(SOURCES, hours);
    // Outlets in other languages: the headlines each would show the editor (its budget, below),
    // put into English first. The original headline is kept; the writer reads the article itself.
    const foreign = budgetItems(items.filter((it) => isForeign(it) && !SEARCH_ONLY.has(it.sourceId)));
    const english = await translateTitles(foreign, meter, {
      batch: useBatch,
      deadline: new Date(Date.now() + 15 * 60e3),
      stateFile: path.join(WORK, "batch-translate.json"),
    });
    const translated = applyTranslations(foreign, english);
    // Each owner gets a budget per section, sampled across the whole window (pipeline/budget.ts).
    const readable = linkRepublished(
      [...items.filter((it) => !isForeign(it) && isMostlyLatin(it.title)), ...translated].filter((it) => it.title.split(/\s+/).length >= 4),
    );
    log(`${readable.filter((i) => i.alt).length} headline-only items have a full republished copy we may read`);
    // Everything readable stays in a library for finding other reports of picked stories.
    const library = readable.filter((it) => it.pages !== false || it.alt || it.body);
    gathered = {
      items: budgetItems(readable.filter((it) => !SEARCH_ONLY.has(it.sourceId))),
      library,
      stats: { ...stats, gatheredAt, windowHours: hours, translated: translated.length },
    };
    writeJson(path.join(WORK, "items.json"), gathered);
  }
  const items = new Map(gathered.items.map((i) => [i.id, i]));
  log(`items for editor: ${items.size}`);

  let videos = cached<VideoItem[]>("videos.json");
  if (!videos) {
    videos = await gatherVideos(slot === "am" ? 16 : 14);
    writeJson(path.join(WORK, "videos.json"), videos);
  }
  const videoById = new Map(videos.map((v) => [v.id, v]));

  // 2. Editor
  let slate = cached<Slate>("slate.json");
  if (!slate) {
    const { req, aliases } = buildEditorRequest({ items: gathered.items, videos, previousHeadlines: previousHeadlines(), recentSagas: recentSagas(), editionLabel });
    log(`editor: asking ${req.model} (${req.user.length} chars)…`);
    // Batch (half price). The owner prefers cost to punctuality, so wait until 40 minutes before
    // publication (at least 25 minutes) before paying full price for a direct call. On
    // 2026-11-24 a 25-minute limit expired and the direct re-run doubled the editor's cost.
    const res = await planEdition(req, meter, {
      batch: useBatch,
      deadline: new Date(Math.max(publishAt.getTime() - 40 * 60e3, Date.now() + 25 * 60e3)),
      stateFile: path.join(WORK, "batch-editor.json"),
    });
    if (!res.ok) throw new Error(`editor failed: ${res.error}`);
    writeJson(path.join(WORK, "slate.raw.json"), res.data);
    slate = cleanSlate(unalias(res.data, aliases), items, new Set(videoById.keys()));
    writeJson(path.join(WORK, "slate.json"), slate);
    log(`editor: ${res.data.stories.length} candidates, ${slate.stories.length} chosen, ${slate.reserves?.length ?? 0} reserves, cost so far $${meter.total.toFixed(3)}`);
    const chosen = slate.stories;
    log(`sections: ${SECTION_IDS.map((sid) => `${sid} ${chosen.filter((s) => s.section === sid).length}`).join(", ")}`);
    const acc = chosen.filter((s) => s.beat && s.beat !== "other").map((s) => `${s.key} (${s.beat}${s.beyondMetros ? ", beyond metros" : ""})`);
    log(`accountability: ${acc.length ? acc.join(", ") : "none: the floor was not met"}`);
  }
  {
    // Visibility: contested stories whose sources all sit on one side of centre.
    const side = (id: string) => items.get(id)?.leaning ?? "centre";
    const oneSided = slate.stories.filter((p) => {
      if (!p.contested) return false;
      const l = p.itemIds.map(side);
      return !(l.some((x) => x === "left" || x === "centre-left") && l.some((x) => x === "right" || x === "centre-right"));
    });
    if (oneSided.length) log(`contested stories missing one side's sources: ${oneSided.map((p) => p.key).join(", ")}`);
  }
  let picks = slate.stories;
  if (maxStories) picks = picks.slice(0, maxStories);
  {
    // Repeats of the last week and a second Anthropic story go; reserves take their places.
    const fixed = fixSlate(picks, (slate.reserves ??= []), items, pastSourceUrls(EDITIONS, date));
    for (const n of fixed.notes) log(`slate: ${n}`);
    picks = fixed.picks;
  }

  // 3. Enrich the chosen items (article text + og:image)
  const pagesFile = path.join(WORK, "pages.json");
  const pageCache = new Map<string, PageInfo>(Object.entries(readJson<Record<string, PageInfo>>(pagesFile) ?? {}));
  const toRead = [...new Set(picks.flatMap((p) => p.itemIds))]
    .map((id) => items.get(id)!)
    .filter((it) => it && (it.body || it.alt || (it.pages !== false && !NO_PAGES.has(it.sourceId))) && !pageCache.has(it.id));
  log(`reading ${toRead.length} article pages…`);
  await mapLimit(toRead, 8, async (it) => {
    const page = it.body && it.pages === false ? { ok: false, status: 0 } : await readPage(it.alt ?? it.link);
    // Full text that came with the item (the Guardian's API) beats a page we couldn't parse.
    if (it.body && (page.text?.length ?? 0) < it.body.length * 0.8) {
      Object.assign(page, { ok: true, text: it.body.length > 14_000 ? it.body.slice(0, 14_000) + " …" : it.body });
    }
    pageCache.set(it.id, page);
  });
  writeJson(pagesFile, Object.fromEntries(pageCache));

  // 3b. Stories with fewer than three full texts to write from: find other outlets' reports of the
  // same event (pipeline/coverage.ts) and read those we may. Saved, so a re-run doesn't repeat it.
  let coverage = cached<{ items: FeedItem[]; added: Record<string, string[]> }>("coverage.json");
  if (!coverage) {
    coverage = { items: [], added: {} };
    const fullTexts = (p: SlatePick) => p.itemIds.filter((id) => (pageCache.get(id)?.text?.length ?? 0) >= 800).length;
    const needMore = picks.filter((p) => fullTexts(p) < 3);
    log(`searching for more coverage of ${needMore.length} stories…`);
    const stopAt = Date.now() + 12 * 60e3; // never let the search hold up the edition
    for (const p of needMore) {
      if (Date.now() > stopAt) {
        log("coverage search: out of time, stopping");
        break;
      }
      const first = items.get(p.itemIds[0]);
      if (!first) continue;
      const have = new Set(p.itemIds.map((id) => canonicalOutlet(items.get(id)?.outlet ?? "")));
      const pages = new Map<string, PageInfo>();
      const found = await findCoverage(p.workingHeadline, first, have, async (url) => {
        const page = await readPage(url);
        pages.set(url, page);
        return page.ok ? page.text : undefined;
      }, 2, gathered.library ?? []).catch((e) => {
        log(`coverage search failed for ${p.key}: ${(e as Error).message}`);
        return [];
      });
      for (const f of found) {
        coverage.items.push(f.item);
        pageCache.set(f.item.id, pages.get(f.item.alt ?? f.item.link) ?? { ok: true, status: 200, text: f.text });
        (coverage.added[p.key] ??= []).push(f.item.id);
      }
    }
    writeJson(path.join(WORK, "coverage.json"), coverage);
    writeJson(pagesFile, Object.fromEntries(pageCache));
  }
  for (const it of coverage.items) items.set(it.id, it);
  for (const p of picks) for (const id of coverage.added[p.key] ?? []) if (!p.itemIds.includes(id)) p.itemIds.push(id);
  log(`coverage search added ${coverage.items.length} reports to ${Object.keys(coverage.added).length} stories`);
  const okPages = [...pageCache.values()].filter((p) => p.ok && p.text).length;
  log(`pages with text: ${okPages}/${pageCache.size}`);

  // Drop stories whose material is too thin to write responsibly. A reserve from the same section
  // takes the place of each: its pages are read first, and it must pass the same test.
  const material = (p: SlatePick) => p.itemIds.reduce((n, id) => n + (pageCache.get(id)?.text?.length ?? 0) + (items.get(id)?.summary.length ?? 0), 0);
  const reserves = [...(slate.reserves ?? [])];
  for (const p of picks.filter((x) => material(x) < 500)) {
    log(`dropping thin story ${p.key} (${material(p)} chars of material)`);
    for (;;) {
      const r = reserves.findIndex((x) => x.section === p.section);
      if (r < 0) break;
      const reserve = reserves.splice(r, 1)[0];
      const unread = reserve.itemIds.map((id) => items.get(id)).filter((it): it is FeedItem => !!it && !pageCache.has(it.id) && !!(it.body || it.alt || (it.pages !== false && !NO_PAGES.has(it.sourceId))));
      await mapLimit(unread, 4, async (it) => {
        const page = it.body && it.pages === false ? { ok: false, status: 0 } : await readPage(it.alt ?? it.link);
        if (it.body && (page.text?.length ?? 0) < it.body.length * 0.8) Object.assign(page, { ok: true, text: it.body.slice(0, 14_000) });
        pageCache.set(it.id, page);
      });
      if (material(reserve) >= 500) {
        log(`reserve ${reserve.key} replaces ${p.key}`);
        picks[picks.indexOf(p)] = { ...reserve, rank: p.rank, lead: false };
        break;
      }
    }
  }
  picks = picks.filter((p) => material(p) >= 500);
  // The owner cap ran when the slate was cleaned, before the coverage search and the reserves
  // brought in other outlets; run it again so no owner leads more than about one story in seven
  // where another outlet can lead (the promise on /standards/).
  spreadFirstSources(picks, items);
  writeJson(pagesFile, Object.fromEntries(pageCache));

  // 4a. The daily under-reported piece (part 4) runs alongside the writing. Saved, "none" too.
  const urFile = path.join(WORK, "underreported.json");
  const urSaved = cached<UnderReported | { none: true }>("underreported.json");
  const urRun: Promise<UnderReported | undefined> = urSaved
    ? Promise.resolve("none" in urSaved ? undefined : urSaved)
    : underReported({
        library: gathered.library ?? [],
        picks,
        items,
        read: readPage,
        meter,
        batch: useBatch,
        deadline: new Date(Math.max(publishAt.getTime() - 10 * 60e3, Date.now() + 40 * 60e3)),
        workDir: WORK,
        editionLabel,
        pastHeadlines: pastStories(EDITIONS, date).map((s) => s.headline),
      }).then((r) => {
        writeJson(urFile, r ?? { none: true });
        return r;
      });

  // 4. Write
  const storiesDir = path.join(WORK, "stories");
  fs.mkdirSync(storiesDir, { recursive: true });
  const written = new Map<string, WrittenStory>();
  for (const p of picks) {
    const s = cached<WrittenStory>(`stories/${p.key}.json`);
    if (s) written.set(p.key, s);
  }
  const docsFor = (p: SlatePick) => sourceDocs(p, items, pageCache);

  // Context for who's who and what came before (part 3): our own stories from the last two weeks
  // and the Wikipedia leads the editor asked for. Saved, so a re-run doesn't fetch them again.
  const contextFile = path.join(WORK, "context.json");
  const wiki = new Map<string, string>(Object.entries(readJson<Record<string, string>>(contextFile) ?? {}));
  const names = [...new Set(picks.flatMap((p) => (p.contextNames ?? []).slice(0, 3)).map((n) => n.trim()).filter((n) => n && !wiki.has(n)))];
  if (names.length) log(`reading ${names.length} Wikipedia leads for context…`);
  await mapLimit(names, 4, async (n) => {
    wiki.set(n, (await wikiLead(n).catch(() => undefined)) ?? "");
  });
  writeJson(contextFile, Object.fromEntries(wiki));
  const past = pastStories(EDITIONS, date);
  const contextFor = (p: SlatePick) =>
    contextBlock(
      matchPast(p.workingHeadline, past),
      (p.contextNames ?? []).slice(0, 3).map((n) => ({ title: n.trim(), text: wiki.get(n.trim()) ?? "" })).filter((w) => w.text),
    );

  const todo = picks.filter((p) => !written.has(p.key));
  const reqs = todo.map((p) => buildWriterRequest(p, docsFor(p), editionLabel, contextFor(p)));
  log(`writing ${reqs.length} stories (${useBatch ? "batch" : "direct"})…`);
  let results: Map<string, JsonResult<WrittenStory>>;
  if (useBatch) {
    results = await runBatch<WrittenStory>(reqs, meter, {
      // Re-running a past edition: give the batch an hour rather than an already-passed deadline.
      deadline: new Date(Math.max(publishAt.getTime() - 15 * 60e3, Date.now() + 60 * 60e3)),
      stateFile: path.join(WORK, "batch-writer.json"),
    });
  } else {
    results = new Map();
    await mapLimit(reqs, 6, async (r) => {
      results.set(r.customId, await callJson<WrittenStory>(r, meter));
    });
  }
  for (const p of todo) {
    const r = results.get(storyCustomId(p.key));
    if (r?.ok) {
      written.set(p.key, r.data);
      writeJson(path.join(storiesDir, `${p.key}.json`), r.data);
    } else log(`story ${p.key} failed: ${r && !r.ok ? r.error : "missing"}`);
  }
  log(`written ${written.size}/${picks.length}, cost so far $${meter.total.toFixed(3)}`);

  // 5. Style and copy checks → one revision for stories with problems (machine-sounding words,
  // talk about sources, an outlet named over and over, copied wording, crowded figures, relative
  // dates that go stale, "first / only / record" claims no source makes). At most
  // 25 a day, the worst first, so a bad day can't double the bill.
  const problems = (p: SlatePick, w: WrittenStory) => {
    const srcs = p.itemIds.map((id) => pageCache.get(id)?.text ?? "").filter(Boolean);
    const outlets = p.itemIds.map((id) => canonicalOutlet(items.get(id)?.outlet ?? "")).filter(Boolean);
    const given = [docsFor(p), contextFor(p)];
    return [
      ...findAiTells(storyText(w)),
      ...findCopyProblems(w.body.join("\n"), srcs, outlets),
      ...findDateProblems(storyText(w), Number(date.slice(5, 7)) - 1),
      ...findWeekdayProblems(storyText(w), date),
      ...findClaimProblems(storyText(w), given),
      ...findNumberProblems(storyText(w), given),
      ...findStockLines(w.body),
    ];
  };
  const flagged = picks
    .filter((p) => written.has(p.key) && !fs.existsSync(path.join(storiesDir, `${p.key}.revised`)))
    .map((p) => ({ p, tells: problems(p, written.get(p.key)!) }))
    .filter((x) => x.tells.length)
    .sort((a, b) => b.tells.length - a.tells.length);
  const revise = flagged.slice(0, 25);
  if (flagged.length) log(`revising ${revise.length} of ${flagged.length} stories with style or copy problems…`);
  const revReqs = revise.map(({ p, tells }) => buildRevisionRequest(p, written.get(p.key)!, tells, docsFor(p), editionLabel, contextFor(p)));
  let revised: Map<string, JsonResult<WrittenStory>>;
  if (useBatch && revReqs.length) {
    revised = await runBatch<WrittenStory>(revReqs, meter, {
      deadline: new Date(Math.max(publishAt.getTime() - 5 * 60e3, Date.now() + 30 * 60e3)),
      stateFile: path.join(WORK, "batch-revise.json"),
    });
  } else {
    revised = new Map();
    await mapLimit(revReqs, 4, async (r) => {
      revised.set(r.customId, await callJson<WrittenStory>(r, meter));
    });
  }
  for (const [i, { p, tells }] of revise.entries()) {
    const r = revised.get(revReqs[i].customId);
    if (!r?.ok) continue;
    const left = problems(p, r.data);
    log(`revised ${p.key}: [${tells.join("; ")}] → [${left.join("; ")}]`);
    fs.writeFileSync(path.join(storiesDir, `${p.key}.revised`), "");
    if (left.length <= tells.length) {
      written.set(p.key, r.data);
      writeJson(path.join(storiesDir, `${p.key}.json`), r.data);
    }
  }

  // Reports about some other event that slipped into a story's group: not credited, and their
  // pictures not used.
  for (const p of picks) {
    const w = written.get(p.key);
    if (!w) continue;
    const stray = strayItems(p, items, { headline: w.headline, text: storyText(w) }, (id) => pageCache.get(id)?.text);
    if (!stray.length) continue;
    log(`stray reports dropped from ${p.key}: ${stray.map((id) => items.get(id)?.title).join(" | ")}`);
    p.itemIds = p.itemIds.filter((id) => !stray.includes(id));
  }

  // 6. Pictures
  const imagesFile = path.join(WORK, "images.json");
  const images = new Map<string, StoryImage | null>(Object.entries(readJson<Record<string, StoryImage | null>>(imagesFile) ?? {}));
  const needImg = picks.filter((p) => written.has(p.key) && !images.has(p.key));
  log(`choosing pictures for ${needImg.length} stories…`);
  await mapLimit(needImg, 6, async (p) => {
    const w = written.get(p.key)!;
    const cands: ImageCandidate[] = [];
    for (const id of p.itemIds) {
      const it = items.get(id);
      if (!it) continue;
      const page = pageCache.get(id);
      // A republished copy's picture belongs to the republisher, whom the story doesn't credit.
      // A page that asks search engines not to preview its pictures gets the same from us.
      if (page?.noImagePreview) continue;
      const credits = [page?.ogImageAlt, page?.imageCredits].filter(Boolean).join(" | ");
      const alt = page?.ogImageAlt && page.ogImageAlt.length >= 12 && page.ogImageAlt !== it.title ? page.ogImageAlt : undefined;
      if (page?.ogImage && !it.alt) cands.push({ url: page.ogImage, outlet: it.outlet, sourceUrl: it.link, declaredWidth: page.ogImageWidth, from: "og", alt, credits, published: it.published });
      if (it.image) cands.push({ url: it.image, outlet: it.outlet, sourceUrl: it.link, from: "rss", credits, published: it.published });
    }
    // Alt text must describe the picture: the publisher's own description, else a plain note of
    // where it is from (the writer never sees the picture, so its guess can be wrong).
    let img = await chooseOutletImage(cands, `Picture from the report this story draws on`);
    if (!img) img = await wikimediaImage(w.imageQuery, w.imageAlt || w.headline);
    images.set(p.key, img ?? null);
  });
  // One picture on several stories is an outlet's stock or logo image, not a news photo.
  const uses = new Map<string, number>();
  for (const img of images.values()) if (img?.kind === "outlet") uses.set(img.url, (uses.get(img.url) ?? 0) + 1);
  for (const [key, img] of images) {
    if (img?.kind !== "outlet" || (uses.get(img.url) ?? 0) < 2) continue;
    const w = written.get(key);
    log(`picture used by ${uses.get(img.url)} stories, dropped: ${img.url}`);
    images.set(key, (w ? await wikimediaImage(w.imageQuery, w.imageAlt || w.headline) : undefined) ?? null);
  }
  writeJson(imagesFile, Object.fromEntries(images));

  const ur = await urRun;
  let urImage: StoryImage | undefined;
  if (ur) {
    const cands: ImageCandidate[] = [];
    if (ur.page.ogImage) cands.push({ url: ur.page.ogImage, outlet: ur.item.outlet, sourceUrl: ur.item.link, declaredWidth: ur.page.ogImageWidth, from: "og" });
    if (ur.item.image) cands.push({ url: ur.item.image, outlet: ur.item.outlet, sourceUrl: ur.item.link, from: "rss" });
    urImage = (await chooseOutletImage(cands, ur.piece.imageAlt || ur.piece.headline)) ?? (await wikimediaImage(ur.piece.imageQuery, ur.piece.imageAlt || ur.piece.headline));
  }

  // 7. Data panels (weather, markets, AI & software lists, charts)
  let panels = cached<Panels>("panels.json");
  if (!panels) {
    panels = await gatherPanels({ meter, marketsDir: path.join(ROOT, "data/markets") });
    writeJson(path.join(WORK, "panels.json"), panels);
  }

  // 8. Assemble edition
  const usedSlugs = new Set<string>();
  const stories = picks
    .filter((p) => written.has(p.key))
    .map((p, i) => {
      const w = written.get(p.key)!;
      let id = slugify(w.headline);
      while (usedSlugs.has(id)) id += "-2";
      usedSlugs.add(id);
      const words = [...w.body, w.background, w.whatNext ?? ""].join(" ").split(/\s+/).length;
      const v = p.videoId ? videoById.get(p.videoId) : undefined;
      const sourceUrls = new Set(p.itemIds.map((id) => items.get(id)?.link).filter(Boolean));
      // Writers are told links aren't needed; any that appear must point at one of this story's sources.
      const unlink = (t: string) => t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label: string, url: string) => (sourceUrls.has(url) ? m : label));
      const img = images.get(p.key) ?? undefined;
      return {
        id,
        key: p.key,
        section: p.section,
        rank: i + 1,
        lead: p.lead,
        headline: w.headline,
        dek: w.dek,
        summary: w.summary,
        body: w.body.map(unlink),
        keyFacts: w.keyFacts,
        background: w.background,
        // On a running story the background is "The story so far", shown before the body.
        storySoFar: !!p.saga && !!w.background?.trim(),
        // The running story's id links its stories across editions ("Earlier coverage").
        saga: p.saga || undefined,
        whatNext: w.whatNext ?? "",
        disclosure: ABOUT_ANTHROPIC.test(`${w.headline}\n${w.body.join("\n")}`) ? DISCLOSURE : undefined,
        readingGrade: readingGrade(w.body.join(" ")),
        perspectives: p.contested && w.perspectives.length >= 2 ? w.perspectives : [],
        dateline: w.dateline,
        developing: w.developing,
        image: img,
        // Drawn on the site only when every value is a figure the sources print.
        chart: checkedChart(w.chart, [docsFor(p), contextFor(p)]),
        video: v ? { youtubeId: v.youtubeId, title: v.title, channel: v.channel } : undefined,
        // One entry per outlet: a second report from the same outlet is not a second source.
        sources: p.itemIds
          .map((id) => items.get(id))
          .filter((x): x is FeedItem => !!x)
          .filter((x, i, all) => all.findIndex((y) => canonicalOutlet(y.outlet) === canonicalOutlet(x.outlet)) === i)
          .map((x) => ({ outlet: canonicalOutlet(x.outlet), title: x.title, url: x.link, leaning: leaningFor(x.outlet) ?? x.leaning, ...(x.lang ? { lang: x.lang } : {}) })),
        tags: w.tags,
        readingMinutes: Math.max(1, Math.round(words / 220)),
        special: undefined as { kind: "under-reported"; label: string; basedOn: string[] } | undefined,
        notChecked: undefined as string | undefined,
      };
    });
  if (ur) {
    const w = ur.piece;
    let id = slugify(w.headline);
    while (usedSlugs.has(id)) id += "-2";
    const outlet = canonicalOutlet(ur.item.outlet);
    stories.push({
      id,
      key: "under-reported",
      section: ur.section,
      rank: stories.length + 1,
      lead: false,
      headline: w.headline,
      dek: w.dek,
      summary: w.summary,
      body: w.body,
      keyFacts: w.keyFacts,
      background: w.background,
      storySoFar: false,
      saga: undefined,
      whatNext: w.whatNext,
      disclosure: undefined,
      readingGrade: readingGrade(w.body.join(" ")),
      perspectives: [],
      dateline: w.dateline,
      developing: false,
      image: urImage,
      chart: undefined,
      video: undefined,
      sources: [{ outlet, title: ur.item.title, url: ur.item.link, leaning: leaningFor(ur.item.outlet) ?? ur.item.leaning }],
      tags: w.tags,
      readingMinutes: Math.max(1, Math.round(w.body.join(" ").split(/\s+/).length / 220)),
      special: { kind: "under-reported", label: "Measured Edition analysis", basedOn: [outlet] },
      notChecked: w.notChecked,
    });
  }

  // 8b. The front page, decided with the finished stories in hand: the four leads and "In brief".
  const slateLead = stories.filter((s) => s.lead).sort((a, b) => a.rank - b.rank).map((s) => s.id);
  let front = cached<FrontPlan>("front.json");
  if (!front) {
    front = await planFront(
      stories.map((s) => ({
        id: s.id,
        section: s.section,
        headline: s.headline,
        summary: s.summary,
        text: [s.headline, s.dek, s.summary, ...s.body, ...s.keyFacts, s.background ?? "", s.whatNext ?? ""].join("\n"),
        outlets: s.sources.length,
        special: !!s.special,
      })),
      slateLead,
      editionLabel,
      meter,
    );
    writeJson(path.join(WORK, "front.json"), front);
  }
  const lead = front.lead.length ? front.lead : slateLead;
  for (const s of stories) s.lead = lead.includes(s.id);
  const sections = SECTION_IDS.map((sid) => ({
    id: sid,
    name: SECTION_NAMES[sid],
    storyIds: stories.filter((s) => s.section === sid && !s.lead).sort((a, b) => a.rank - b.rank).map((s) => s.id),
  })).filter((s) => s.storyIds.length > 0 || (s.id === "weather" && panels.weather) || (s.id === "ai-software" && panels.tech) || (s.id === "entertainment" && panels.culture));

  const edition = {
    id: editionId,
    date,
    slot: slot === "am" ? "morning" : "evening",
    publishedAt: new Date().toISOString(),
    lead,
    brief: front.brief,
    sections,
    stories: stories.map(({ key: _k, lead: _l, ...rest }) => rest),
    panels,
    stats: {
      feedsScanned: gathered.stats.feedsOk,
      gatheredAt: gathered.stats.gatheredAt,
      itemsSeen: gathered.stats.itemsSeen,
      pagesRead: okPages,
      costUsd: Math.round(meter.total * 1000) / 1000,
      // For the morning check: GitHub shows run logs only to signed-in accounts.
      feedsTried: gathered.stats.feedsTried,
      feedsFailed: (gathered.stats.failed ?? []).map((f) => `${f.id} (${[f.status || "", f.note].filter(Boolean).join(" ")})`),
      windowHours: gathered.stats.windowHours,
      translated: gathered.stats.translated ?? 0,
      languageCredits: stories.reduce((n, s) => n + s.sources.filter((x) => x.lang).length, 0),
      readingGrade: Math.round((stories.reduce((n, s) => n + s.readingGrade, 0) / Math.max(1, stories.length)) * 10) / 10,
      coverageAdded: Object.fromEntries(picks.filter((p) => coverage.added[p.key]?.length).map((p) => [p.workingHeadline.slice(0, 80), coverage.added[p.key].map((id) => items.get(id)?.outlet ?? id)])),
    },
  };
  if (stories.length < 15 && !maxStories) throw new Error(`only ${stories.length} stories written — not publishing`);
  writeJson(path.join(EDITIONS, `${editionId}.json`), edition);
  writeJson(path.join(WORK, "cost.json"), { total: meter.total, byModel: meter.byModel, calls: meter.calls });
  log(`edition written: ${stories.length} stories, ${stories.filter((s) => s.image).length} with pictures, ${stories.filter((s) => s.video).length} with video. Cost $${meter.total.toFixed(3)}`);

  // 9. Build + deploy
  if (!build) return;
  execFileSync(process.execPath, ["site/build.ts", "--data", "data/editions", "--out", "dist"], { stdio: "inherit" });
  if (deploy) {
    execFileSync(path.join(ROOT, "node_modules/.bin/wrangler"), ["deploy"], { stdio: "inherit" });
    log("deployed");
  }
}

main().catch((e) => {
  log(`FAILED: ${(e as Error).stack ?? e}`);
  process.exitCode = 1;
});
