import type { FeedItem } from "./feeds.ts";
import type { PageInfo } from "./enrich.ts";
import type { SlatePick } from "./editor.ts";
import { SECTION_NAMES } from "./editor.ts";
import { WRITER_MODEL, type JsonRequest } from "./llm.ts";
import { WRITER_STYLE } from "./style.ts";
import { LANGUAGE_NAMES } from "../config/languages.ts";

export interface WrittenStory {
  headline: string;
  dek: string;
  summary: string;
  body: string[];
  keyFacts: string[];
  background: string;
  /** Older stories only: folded into paragraph 2 since part 3. */
  whyItMatters?: string;
  whatNext: string;
  perspectives: { label: string; summary: string; outlets: string[] }[];
  dateline: string;
  developing: boolean;
  tags: string[];
  imageQuery: string;
  imageAlt: string;
  /** Figures worth a chart, copied from the sources; no points when there are none. */
  chart?: StoryChart;
}

export interface StoryChart {
  title: string;
  unit: string;
  kind: "time" | "compare";
  points: { label: string; value: number }[];
  /** Who published the figures. */
  note: string;
}

export const STORY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "headline", "dek", "summary", "body", "keyFacts", "background", "whatNext",
    "perspectives", "dateline", "developing", "tags", "imageQuery", "imageAlt", "chart",
  ],
  properties: {
    headline: { type: "string" },
    dek: { type: "string" },
    summary: { type: "string" },
    body: { type: "array", items: { type: "string" } },
    keyFacts: { type: "array", items: { type: "string" } },
    background: { type: "string" },
    whatNext: { type: "string" },
    perspectives: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "summary", "outlets"],
        properties: { label: { type: "string" }, summary: { type: "string" }, outlets: { type: "array", items: { type: "string" } } },
      },
    },
    dateline: { type: "string" },
    developing: { type: "boolean" },
    tags: { type: "array", items: { type: "string" } },
    imageQuery: { type: "string" },
    imageAlt: { type: "string" },
    chart: {
      type: "object",
      additionalProperties: false,
      required: ["title", "unit", "kind", "points", "note"],
      properties: {
        title: { type: "string" },
        unit: { type: "string" },
        kind: { type: "string", enum: ["time", "compare"] },
        points: {
          type: "array",
          items: { type: "object", additionalProperties: false, required: ["label", "value"], properties: { label: { type: "string" }, value: { type: "number" } } },
        },
        note: { type: "string" },
      },
    },
  },
};

const WRITER_SYSTEM = `You write news stories for Measured Edition, a non-partisan news site read in India. You receive an assignment from the editor and the reporting of several outlets on one event. Synthesise them into one original, accurate, balanced story.

${WRITER_STYLE}`;

const PER_SOURCE_CHARS = 7000;
const TOTAL_CHARS = 22000;

export function sourceDocs(pick: SlatePick, items: Map<string, FeedItem>, pages: Map<string, PageInfo>): string {
  let budget = TOTAL_CHARS;
  const docs: string[] = [];
  pick.itemIds.forEach((id, i) => {
    const it = items.get(id);
    if (!it) return;
    const page = pages.get(id);
    let text = page?.text ?? "";
    const room = Math.max(0, Math.min(PER_SOURCE_CHARS, budget));
    if (text.length > room) text = text.slice(0, room).replace(/\s+\S*$/, "") + " …";
    budget -= text.length;
    const summary = it.summary || page?.description || "";
    const lang = it.lang ? LANGUAGE_NAMES[it.lang] ?? it.lang : undefined;
    docs.push(
      `<source n="${i + 1}" outlet="${it.outlet}" leaning="${it.leaning}"${lang ? ` language="${lang}"` : ""} published="${it.published ?? "unknown"}">
TITLE: ${lang && it.originalTitle ? `${it.originalTitle} (in English: ${it.title})` : it.title}
${summary ? `SUMMARY: ${summary}\n` : ""}${text ? `TEXT:\n${text}` : "(headline and summary only)"}
</source>`,
    );
  });
  return docs.join("\n\n");
}

/** Extra guidance for sections whose tone or reader differs from hard news. */
const SECTION_NOTES: Partial<Record<SlatePick["section"], string>> = {
  entertainment:
    "This is the entertainment page: a lighter, livelier tone is welcome, but stay factual and stick to the sources. Attribute rumours and claims to whoever made them. No snark about people's looks, bodies or private lives.",
  "ai-software":
    "Readers want to keep up with AI and software but are not all programmers: explain any technical term in a few plain words the first time it appears. For robots, say what the machine can actually do today and where it works, not only what is promised. Report what was released or announced and what it does; don't repeat marketing claims as fact.",
  startups:
    "The reader is, or wants to be, a founder. Say in plain words what the company does and who pays it, who put in or paid how much, at what valuation when the sources give one, and what the money is for. Then what someone building a company can take from it, only as far as the sources go. For a programme, grant or fund: who can apply, what they get, and the deadline. A company's claims about itself are its claims: attribute them. If the sources are a press release, keep it short.",
  weather:
    "Give the practical picture first: where, when, how much (rain in mm, temperatures, wind speeds), and what officials (IMD or the local weather service) have warned or advised.",
};

/** Batch custom_ids must match ^[a-zA-Z0-9_-]{1,64}$. */
export function storyCustomId(key: string): string {
  return `story_${key}`.slice(0, 64);
}

export function buildWriterRequest(pick: SlatePick, docs: string, editionLabel: string, context = ""): JsonRequest {
  const user = `ASSIGNMENT
Edition: ${editionLabel} (India Standard Time)
Section: ${SECTION_NAMES[pick.section]}
Working headline: ${pick.workingHeadline}
Angle: ${pick.angle}
contested=${pick.contested}${pick.saga ? `\nRunning story (${pick.saga}): background is shown under the heading "The story so far" (don't repeat the heading in it).` : ""}${SECTION_NOTES[pick.section] ? `\nSection note: ${SECTION_NOTES[pick.section]}` : ""}

SOURCE MATERIAL
${docs}
${context ? `\nCONTEXT (for who's who and what came before only; never for facts about today's event)\n${context}\n` : ""}
Write the story.`;
  return {
    customId: storyCustomId(pick.key),
    model: WRITER_MODEL,
    system: WRITER_SYSTEM,
    user,
    schema: STORY_SCHEMA,
    effort: "medium",
    maxTokens: 16000,
  };
}

const REVISION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["edits"],
  properties: {
    edits: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["find", "replace"],
        properties: {
          find: { type: "string", description: "text copied exactly from the draft, long enough to occur once" },
          replace: { type: "string", description: "what to put in its place; empty to delete it" },
        },
      },
    },
  },
};

const REVISION_SYSTEM = `You are the copy editor of Measured Edition, a calm, non-partisan news site read in India. A draft story has problems a checker found. Fix only those, with the smallest edits that do it: each edit gives a passage copied exactly from the draft (a whole sentence is usually right) and its replacement.

- Plain, specific newsroom language: short sentences, plain verbs, British/Indian spelling, sentence case. No stock phrases ("amid", "underscores", "comes as", "in the wake of", "this matters because"), no judging adjectives, no em dashes.
- Never add a fact, figure, date, name or claim. If a passage can't be fixed without one, cut it.
- Copied wording: say the same thing in your own words and order, never more than five words in a row from a source, except inside a quotation, which stays word for word.
- Crowded figures: keep the ones that matter, at most three in a sentence.
- Relative dates ("last week", "this month"): name the date or month if the draft or sources give it, otherwise cut the phrase.
- A figure, "first", "only" or "record" flagged as not in the sources: correct it from the sources given, or cut it.
- If the same words are wrong in several places, one edit is enough: it is applied everywhere they occur.`;

/**
 * Asks for edits, not a new story: rewriting 25 whole stories a day, with every source sent again,
 * was about a fifth of the bill. The sources go along only when a problem needs checking against
 * them (`withSources`).
 */
export function buildRevisionRequest(pick: SlatePick, story: WrittenStory, tells: string[], opts: { docs: string; context?: string; withSources: boolean }): JsonRequest {
  const { imageQuery: _q, imageAlt: _a, tags: _t, chart: _c, ...draft } = story;
  return {
    customId: `revise_${pick.key}`.slice(0, 64),
    model: WRITER_MODEL,
    system: REVISION_SYSTEM,
    user: `PROBLEMS\n${tells.map((t) => `- ${t}`).join("\n")}\n\nDRAFT\n${JSON.stringify(draft, null, 1)}${opts.withSources ? `\n\nSOURCE MATERIAL\n${opts.docs}${opts.context ? `\n\nCONTEXT\n${opts.context}` : ""}` : ""}\n\nReturn the edits.`,
    schema: REVISION_SCHEMA,
    effort: "low",
    maxTokens: 6000,
  };
}

export interface TextEdit {
  find: string;
  replace: string;
}

/** The story with each edit made wherever its text occurs, and how many edits found their text. */
export function applyEdits(story: WrittenStory, edits: TextEdit[]): { story: WrittenStory; applied: number } {
  const out = structuredClone(story);
  let applied = 0;
  for (const { find, replace } of edits) {
    // A few letters would match inside other words.
    if (find.trim().length < 4) continue;
    let hit = false;
    const fix = (s: string) => {
      if (!s?.includes(find)) return s;
      hit = true;
      return s.split(find).join(replace).replace(/ {2,}/g, " ").replace(/ ([.,;:])/g, "$1").trim();
    };
    out.headline = fix(out.headline) || story.headline;
    out.dek = fix(out.dek);
    out.summary = fix(out.summary) || story.summary;
    out.body = out.body.map(fix).filter(Boolean);
    out.keyFacts = out.keyFacts.map(fix).filter(Boolean);
    out.background = fix(out.background);
    out.whatNext = fix(out.whatNext);
    out.perspectives = out.perspectives.map((p) => ({ ...p, summary: fix(p.summary) || p.summary }));
    if (hit) applied++;
  }
  return { story: out, applied };
}

export function storyText(s: WrittenStory): string {
  return [s.dek, s.summary, ...s.body, s.background, s.whatNext ?? "", s.whyItMatters ?? "", ...s.keyFacts].join("\n");
}
