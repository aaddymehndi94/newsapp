// The front-page conference. The editor chose the slate from headlines before anything was
// written; once every story is written, the editor looks at the finished edition once more and
// decides what the reader sees first: the four leads (the first gets the big picture) and "In
// brief", one plain line each for the six to eight other stories a reader skimming the morning
// should not miss. One direct call, about 6K tokens in: roughly 5 cents.
import { CITY_SECTIONS } from "./editor.ts";
import { type CostMeter, EDITOR_MODEL, type JsonRequest, callJson } from "./llm.ts";
import { findAiTells, findNumberProblems } from "./style.ts";
import { log } from "./util.ts";

export interface BriefLine {
  id: string;
  line: string;
}

export interface FrontPlan {
  lead: string[];
  brief: BriefLine[];
}

export interface FrontStory {
  id: string;
  section: string;
  headline: string;
  summary: string;
  /** Everything the line may draw on: the story's own text. */
  text: string;
  outlets: number;
  special?: boolean;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["lead", "brief"],
  properties: {
    lead: { type: "array", items: { type: "string" }, description: "four story ids, most important first" },
    brief: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "line"],
        properties: { id: { type: "string" }, line: { type: "string" } },
      },
    },
  },
};

const isCity = (section: string) => (CITY_SECTIONS as readonly string[]).includes(section);

const SYSTEM = `You are the front-page editor of Measured Edition, a calm, non-partisan morning news site read in India's big cities. Every story in today's edition is written. You decide what the reader sees first.

lead: the four most important stories for a reader in India this morning, most important first. The first gets the biggest picture on the page, so it must be the story of the day: judge by consequence (how many people, how much is at stake), what is genuinely new, and its weight for India and the world, not by how loudly it is being argued about. A war's turn, a national decision with wide effects, a disaster, a major election result or court ruling outranks a political row or a speech. Normally mix India and world. Never a city story (sections ${CITY_SECTIONS.join(", ")}): those are shown only to one city's readers.

brief: six to eight other stories (not the leads, not city stories) that someone skimming should not miss, most important first, spread across sections: India, world, business, science, health, sport. Entertainment only when it is real news. For each, one plain sentence of at most 25 words saying what happened, with the key name, place or figure: a fact, not a teaser and not a headline. Use only what the story itself says; every figure must appear in it. No "this matters", no "amid", no rhetorical questions, no opinion.`;

export function frontRequest(stories: FrontStory[], editionLabel: string): JsonRequest {
  const list = stories
    .filter((s) => !s.special)
    .map((s) => `<story id="${s.id}" section="${s.section}" outlets="${s.outlets}">\n${s.headline}\n${s.summary}\n</story>`)
    .join("\n");
  return {
    customId: "front",
    model: EDITOR_MODEL,
    system: SYSTEM,
    user: `Edition: ${editionLabel}\n\nSTORIES (${stories.length})\n${list}\n\nChoose the leads and write the brief.`,
    schema: SCHEMA,
    effort: "medium",
    maxTokens: 6000,
  };
}

/**
 * What the editor returned, held to the rules: real ids, no city stories, leads first and never
 * repeated in the brief, at most eight lines of at most 200 characters, none with a stock phrase
 * or a figure the story doesn't give. Missing leads are filled from the slate's own.
 */
export function cleanFront(plan: FrontPlan, stories: FrontStory[], slateLead: string[]): FrontPlan {
  const byId = new Map(stories.map((s) => [s.id, s]));
  const ok = (id: string) => byId.has(id) && !isCity(byId.get(id)!.section) && !byId.get(id)!.special;
  const lead: string[] = [];
  for (const id of [...plan.lead, ...slateLead]) if (ok(id) && !lead.includes(id) && lead.length < 4) lead.push(id);
  const brief: BriefLine[] = [];
  for (const b of plan.brief) {
    const line = b.line.trim().replace(/\s+/g, " ");
    const s = byId.get(b.id);
    if (!s || !ok(b.id) || lead.includes(b.id) || brief.some((x) => x.id === b.id) || brief.length >= 8) continue;
    if (!line || line.length > 200 || findAiTells(line).length || findNumberProblems(line, [s.text, s.headline, s.summary]).length) continue;
    brief.push({ id: b.id, line: /[.!?]$/.test(line) ? line : `${line}.` });
  }
  return { lead, brief };
}

/** Never throws: on any failure the slate's leads stand and there is no brief. */
export async function planFront(stories: FrontStory[], slateLead: string[], editionLabel: string, meter: CostMeter): Promise<FrontPlan> {
  const res = await callJson<FrontPlan>(frontRequest(stories, editionLabel), meter).catch((e) => ({ ok: false as const, error: String(e) }));
  if (!res.ok) {
    log(`front page: editor call failed (${res.error}); keeping the slate's leads, no brief`);
    return { lead: slateLead, brief: [] };
  }
  const plan = cleanFront(res.data, stories, slateLead);
  const moved = plan.lead.filter((id, i) => slateLead[i] !== id).length;
  log(`front page: ${moved ? `leads reordered (${plan.lead.join(", ")})` : "leads kept"}; brief of ${plan.brief.length} (${res.data.brief.length - plan.brief.length} lines dropped by the checks)`);
  return plan;
}
