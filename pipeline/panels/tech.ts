// AI & software panel: what developers are paying attention to, with a one-line note on each
// thing written for a general reader.
//   Rising on GitHub: the projects of any age that gained the most stars today (github.com/trending,
//   details from the GitHub API) and the fastest-starting new ones, minus any we listed lately.
//   Trending on Hugging Face: the Hub's own trending sort (Hugging Face API).
//   New tools: "Show HN" launches with the most points in the last 3 days (HN Algolia API).
import fs from "node:fs";
import path from "node:path";
import type { ModelItem, RepoItem, TechPanel, ToolItem } from "../../site/types.ts";
import { type CostMeter, type JsonRequest, WRITER_MODEL, callJson } from "../llm.ts";
import { allowedByRobots } from "../robots.ts";
import { UA_SHORT, fetchText, log, mapLimit, stripHtml } from "../util.ts";

/** What the model says of one item. */
export interface Note {
  what: string;
  area: string;
  /** 1 to 3: how much our reader would get from it. */
  use: number;
  keep: boolean;
}

interface Candidate {
  id: string;
  kind: "repo" | "model" | "tool";
  name: string;
  blurb: string;
  excerpt: string;
}

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const r = await fetch(url, {
    headers: { "user-agent": UA_SHORT, accept: "application/json", ...headers },
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return (await r.json()) as T;
}

function githubHeaders(): Record<string, string> {
  const t = process.env.GITHUB_TOKEN;
  return { accept: "application/vnd.github+json", ...(t ? { authorization: `Bearer ${t}` } : {}) };
}

/** Plain text from the start of a README: no front matter, HTML, images, badges or code. */
export function readmeExcerpt(md: string, max = 1200): string {
  return stripHtml(
    md
      .replace(/^---\n[\s\S]*?\n---\n/, "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^#+\s*/gm, ""),
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

interface GhRepo {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  language: string | null;
  created_at: string;
  fork: boolean;
  archived: boolean;
  forks_count: number;
}

const MIN_STARS = 300;
const MIN_PER_DAY = 100;
/** How many go to the model, and how many of those the list prints. */
const CANDIDATES = 30;
const SHOWN = 6;
/** GitHub's trending pages: all languages, then the ones whose own lists reach past the top ten. */
const TRENDING_PAGES = ["", "python", "typescript", "javascript", "go", "rust", "c++"];

/** The rows of a github.com/trending page: each project and the stars it gained today. */
export function parseTrending(html: string): { name: string; today: number }[] {
  return html.split('<article class="Box-row">').slice(1).flatMap((row) => {
    const name = row.match(/<h2[^>]*>[\s\S]*?href="\/([\w.-]+\/[\w.-]+)"/)?.[1];
    const today = Number(row.match(/([\d,]+)\s+stars? today/)?.[1].replace(/,/g, ""));
    return name && today > 0 ? [{ name, today }] : [];
  });
}

export type RisingRepo = GhRepo & { perDay: number; today?: number };

/**
 * The mechanical checks before the model reads each README. A project's pace is the stars it gained
 * today, from GitHub's trending pages; one too new to be there has its average since it was created,
 * which for something a few days old is much the same. It must gain at least 100 a day, have 300
 * stars and a description, not be a fork or archived, not have been in our list lately, and have
 * been forked by at least 1 in 100 of the people who starred it: bought stars rarely come with
 * forks. Fastest-rising first.
 */
export function vetRepos(items: GhRepo[], now: number, today: Map<string, number> = new Map(), shown: Set<string> = new Set()): RisingRepo[] {
  const seen = new Set<string>();
  return items
    .filter((r) => !seen.has(r.full_name.toLowerCase()) && seen.add(r.full_name.toLowerCase()))
    .filter((r) => !shown.has(r.full_name.toLowerCase()))
    .filter((r) => !r.fork && !r.archived && r.description?.trim() && r.stargazers_count >= MIN_STARS && r.forks_count >= r.stargazers_count / 100)
    .map((r) => {
      const gained = today.get(r.full_name.toLowerCase());
      return { ...r, ...(gained ? { today: gained } : {}), perDay: gained ?? Math.round(r.stargazers_count / Math.max(1, (now - Date.parse(r.created_at)) / 86400e3)) };
    })
    .filter((r) => r.perDay >= MIN_PER_DAY)
    .sort((a, b) => b.perDay - a.perDay);
}

/** Projects our editions listed in the `days` before edition `before`: a reader has seen them. Until
 *  28 Dec 2026 nothing checked, and one project led the list nine days running. */
export function shownRepos(editionsDir: string, before: string, days = 14): Set<string> {
  const since = new Date(Date.parse(`${before.slice(0, 10)}T00:00:00Z`) - days * 86400e3).toISOString().slice(0, 10);
  const out = new Set<string>();
  for (const f of fs.readdirSync(editionsDir)) {
    if (!f.endsWith(".json") || f.replace(/\.json$/, "") >= before || f.slice(0, 10) < since) continue;
    try {
      const ed = JSON.parse(fs.readFileSync(path.join(editionsDir, f), "utf8")) as { panels?: { tech?: { repos?: { name: string }[] } } };
      for (const r of ed.panels?.tech?.repos ?? []) out.add(r.name.toLowerCase());
    } catch {
      /* a damaged edition gives no names */
    }
  }
  return out;
}

/** The list itself: most useful to our reader first, then fastest-rising, at most two of a kind, so
 *  a week of AI-agent launches doesn't fill it. */
export function pickRepos<T extends { perDay?: number }>(rows: { row: T; note: Note }[], max = SHOWN): (T & { what: string })[] {
  const perArea = new Map<string, number>();
  return rows
    .filter((x) => x.note.keep && x.note.what)
    .sort((a, b) => b.note.use - a.note.use || (b.row.perDay ?? 0) - (a.row.perDay ?? 0))
    .filter((x) => {
      const n = perArea.get(x.note.area) ?? 0;
      perArea.set(x.note.area, n + 1);
      return n < 2;
    })
    .slice(0, max)
    .map((x) => ({ ...x.row, what: x.note.what }));
}

/** Stars gained today by every project on the trending pages. A page that fails is skipped. */
async function trendingToday(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  await mapLimit(TRENDING_PAGES, 2, async (lang) => {
    // The plain pages, which show today: GitHub's robots.txt closes the ones with ?since=.
    const url = `https://github.com/trending${lang ? `/${encodeURIComponent(lang)}` : ""}`;
    if (!(await allowedByRobots(url))) return;
    const r = await fetchText(url, { accept: "text/html", timeoutMs: 25_000, maxBytes: 3_000_000 });
    if (!r.ok) return log(`tech: trending ${lang || "all"} failed (${r.status})`);
    for (const x of parseTrending(r.text)) out.set(x.name.toLowerCase(), x.today);
  });
  return out;
}

export async function githubRepos(shown: Set<string>): Promise<{ repos: Omit<RepoItem, "what">[]; cands: Candidate[] }> {
  const search = async (days: number, n: number) => {
    const since = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
    const q = encodeURIComponent(`created:>${since} stars:>=${MIN_STARS}`);
    return (await getJson<{ items: GhRepo[] }>(`https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=${n}`, githubHeaders())).items;
  };
  const today = await trendingToday();
  // Days-old projects can be too new for the trending pages. Without those pages, fall back to a month.
  const fresh = await search(today.size ? 4 : 30, 50).catch((e: Error) => {
    log(`tech: new-repository search failed: ${e.message}`);
    return [] as GhRepo[];
  });
  const have = new Set(fresh.map((r) => r.full_name.toLowerCase()));
  const wanted = [...today].filter(([name, n]) => n >= MIN_PER_DAY && !have.has(name) && !shown.has(name)).sort((a, b) => b[1] - a[1]).slice(0, 40);
  const listed: GhRepo[] = [];
  await mapLimit(wanted, 4, async ([name]) => {
    try {
      listed.push(await getJson<GhRepo>(`https://api.github.com/repos/${name}`, githubHeaders()));
    } catch {
      /* renamed, gone or refused: leave it out */
    }
  });
  const picked = vetRepos([...listed, ...fresh], Date.now(), today, shown).slice(0, CANDIDATES);
  log(`tech: ${today.size} trending on GitHub, ${listed.length} of ${wanted.length} looked up, ${fresh.length} new, ${shown.size} shown lately; ${picked.length} candidates`);
  const cands: Candidate[] = [];
  await mapLimit(picked, 4, async (r, i) => {
    let excerpt = "";
    try {
      const res = await fetch(`https://api.github.com/repos/${r.full_name}/readme`, {
        headers: { ...githubHeaders(), accept: "application/vnd.github.raw", "user-agent": UA_SHORT },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) excerpt = readmeExcerpt(await res.text());
    } catch {
      /* the description alone will do */
    }
    cands[i] = { id: `r${i}`, kind: "repo", name: r.full_name, blurb: r.description ?? "", excerpt };
  });
  return {
    repos: picked.map((r) => ({ name: r.full_name, url: r.html_url, stars: r.stargazers_count, perDay: r.perDay, ...(r.today ? { today: r.today } : {}), language: r.language ?? undefined, createdAt: r.created_at })),
    cands: cands.filter(Boolean),
  };
}

interface HfModel {
  id: string;
  likes: number;
  downloads: number;
  pipeline_tag?: string;
}

async function hfModels(): Promise<{ models: Omit<ModelItem, "what">[]; cands: Candidate[] }> {
  const list = await getJson<HfModel[]>("https://huggingface.co/api/models?sort=trendingScore&direction=-1&limit=10");
  const cands: Candidate[] = [];
  await mapLimit(list, 4, async (m, i) => {
    const r = await fetchText(`https://huggingface.co/${m.id}/raw/main/README.md`, { accept: "text/plain", timeoutMs: 20_000, maxBytes: 200_000 });
    cands[i] = { id: `m${i}`, kind: "model", name: m.id, blurb: m.pipeline_tag ?? "", excerpt: r.ok ? readmeExcerpt(r.text) : "" };
  });
  return {
    models: list.map((m) => ({ name: m.id, url: `https://huggingface.co/${m.id}`, likes: m.likes, downloads: m.downloads, task: m.pipeline_tag })),
    cands: cands.filter(Boolean),
  };
}

interface HnHit {
  objectID: string;
  title: string;
  url: string | null;
  points: number;
  num_comments: number;
}

async function showHn(): Promise<{ tools: Omit<ToolItem, "what">[]; cands: Candidate[] }> {
  const since = Math.floor(Date.now() / 1000) - 3 * 86400;
  const j = await getJson<{ hits: HnHit[] }>(
    `https://hn.algolia.com/api/v1/search?tags=show_hn&numericFilters=created_at_i>${since},points>40&hitsPerPage=40`,
  );
  const hits = j.hits.sort((a, b) => b.points - a.points).slice(0, 10);
  const tools = hits.map((h) => {
    const title = h.title.replace(/^Show HN:\s*/i, "").trim();
    const name = title.split(/\s+[–—-]\s+|:\s+|,\s+/)[0].trim().slice(0, 60) || title.slice(0, 60);
    const discussionUrl = `https://news.ycombinator.com/item?id=${h.objectID}`;
    return { name, url: h.url || discussionUrl, discussionUrl, points: h.points, comments: h.num_comments };
  });
  const cands = hits.map((h, i) => ({ id: `t${i}`, kind: "tool" as const, name: tools[i].name, blurb: h.title, excerpt: "" }));
  return { tools, cands };
}

const NOTES_SYSTEM = `You write the one-line notes in the "AI & software" panel of Measured Edition, a news site for a general reader in India who wants to keep up with technology. Each item is a GitHub project gaining stars fast, a trending Hugging Face model, or a tool someone launched on Hacker News.

For each item write "what": one plain sentence of at most 20 words saying what it is or does and who would use it. Use only the material given; do not guess at features. No hype or marketing words (no "powerful", "seamless", "revolutionary", "cutting-edge", "game-changing"). Avoid jargon a curious non-programmer would not know, or explain it in a few words. Start with the thing itself, e.g. "A command-line tool that…", "An open-weight model from …".

"area": what kind of thing it is; choose the closest: ai-agent (assistants and coding agents, and skills, plug-ins or tools for them), ai-other (models, training, image, voice or video AI), app (something an ordinary person can install and use), developer (languages, libraries, frameworks, databases), data (datasets, analysis, science), design (graphics, 3D, games, film), security, hardware (robots, electronics, radio), learning (courses, guides), other.

"use": how much this reader would get from knowing about it. The reader is curious, keeps up with technology and may be starting a company, but isn't a specialist. 3: they could use it themselves or build on it this week, or it shows something new that is worth knowing. 2: useful to many programmers. 1: a niche tool, a near-copy of many others, a joke or a protest.

Set keep=false for anything spam-like, risky or not worth a reader's time:
- star-farmed, empty or placeholder repositories, and anything where the material doesn't show what it does;
- claims that look like malware bait, such as running an unreleased or console-only game on PC, "free" paid software, or download links to executables with no source;
- piracy, cheats, cracks, account or verification bypasses, and emulators or "ports" of current-generation consoles or games;
- crypto token promotions, adult content, homework dumps and lists of links;
- repositories whose README is not in English.`;

const NOTES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "what", "area", "use", "keep"],
        properties: {
          id: { type: "string" },
          what: { type: "string" },
          area: { type: "string", enum: ["ai-agent", "ai-other", "app", "developer", "data", "design", "security", "hardware", "learning", "other"] },
          use: { type: "integer", enum: [1, 2, 3] },
          keep: { type: "boolean" },
        },
      },
    },
  },
};

async function notes(cands: Candidate[], meter: CostMeter): Promise<Map<string, Note>> {
  const user = cands
    .map((c) => `[${c.id}] ${c.kind}: ${c.name}\n${c.blurb ? `Description: ${c.blurb}\n` : ""}${c.excerpt ? `README start: ${c.excerpt}\n` : ""}`)
    .join("\n");
  const req: JsonRequest = { customId: "tech_notes", model: WRITER_MODEL, system: NOTES_SYSTEM, user, schema: NOTES_SCHEMA, effort: "low", maxTokens: 8000 };
  const r = await callJson<{ items: ({ id: string } & Note)[] }>(req, meter);
  if (!r.ok) throw new Error(`notes: ${r.error}`);
  return new Map(r.data.items.map((x) => [x.id, { ...x, what: x.what.trim() }]));
}

export async function techPanel(meter: CostMeter, shown: Set<string> = new Set()): Promise<TechPanel | undefined> {
  const safe = async <T>(name: string, p: Promise<T>): Promise<T | undefined> => {
    try {
      return await p;
    } catch (e) {
      log(`tech: ${name} failed: ${(e as Error).message}`);
      return undefined;
    }
  };
  const [gh, hf, hn] = await Promise.all([safe("github", githubRepos(shown)), safe("huggingface", hfModels()), safe("show hn", showHn())]);
  const cands = [...(gh?.cands ?? []), ...(hf?.cands ?? []), ...(hn?.cands ?? [])];
  if (cands.length === 0) return undefined;
  const n = await notes(cands, meter);
  const take = <T>(rows: T[] | undefined, prefix: string, max: number): (T & { what: string })[] =>
    (rows ?? [])
      .map((row, i) => ({ row, note: n.get(`${prefix}${i}`) }))
      .filter((x) => x.note?.keep && x.note.what)
      .slice(0, max)
      .map((x) => ({ ...x.row, what: x.note!.what }));
  return {
    fetchedAt: new Date().toISOString(),
    repos: pickRepos((gh?.repos ?? []).flatMap((row, i) => (n.has(`r${i}`) ? [{ row, note: n.get(`r${i}`)! }] : []))),
    models: take(hf?.models, "m", 6),
    tools: take(hn?.tools, "t", 5),
  };
}
