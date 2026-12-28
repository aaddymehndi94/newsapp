// "Deals and openings" in the Startups section: the day's funding rounds, acquisitions and new
// programmes as a list, for a reader who wants to scan them. Most rounds are worth a line, not a
// 300-word story, so the section's stories are the few with something to say and this has the rest.
// One Sonnet call over about 40 headlines and feed summaries: roughly 2 cents.
import type { DealItem, ProgrammeItem, StartupsPanel } from "../../site/types.ts";
import type { FeedItem } from "../feeds.ts";
import { type CostMeter, type JsonRequest, WRITER_MODEL, callJson } from "../llm.ts";
import { findNumberProblems } from "../style.ts";
import { log } from "../util.ts";

const DEAL = /\b(rais(?:es?|ed|ing)|funding|seed|pre-seed|series [a-h]\b|acqui(?:res?|red|sition)|buys?|merg(?:er|es?|ed)|stake|ipo|drhp|valuation|venture|accelerator|incubator|grants?|startups?|start-ups?|fund of funds)\b/i;
/** Share tips and price moves, which use the same words. */
const SHARE_TALK = /\b(shares?|stocks?|share price|futures|buyback|upper circuit)\b/i;
/** A headline about a deal that may happen, unless it also says one has. On 28 Dec 2026 the list gave
 *  a stake a Japanese bank was only weighing as an acquisition. */
const TALKS = /\b(in talks|talks to|may|might|could|weigh(?:s|ing)?|consider(?:s|ing)?|eye(?:s|ing)?|mull(?:s|ing)?|likely|plans? to|look(?:s|ing) to|explor(?:es?|ing)|reportedly|set to|seeks?|seeking)\b/i;
const DONE = /\b(raises|raised|nets|secures|secured|bags|closes|closed|acquires|acquired|buys|bought|completes|completed|launches|launched|files|filed|shuts|merges|merged)\b/i;
const KINDS = ["funding", "acquisition", "ipo", "fund", "shutdown"] as const;

/** Reports that could hold a deal: the startup feeds, and business news whose headline names one. */
export function dealCandidates(items: FeedItem[], max = 45): FeedItem[] {
  const seen = new Set<string>();
  return items
    .filter((it) => (it.tier === "core" || it.tier === "primary" || it.tier === "wire") && !it.lang)
    .filter((it) => it.sectionHint === "startups" || (["business", "tech", "ai"].includes(it.sectionHint) && DEAL.test(it.title) && !SHARE_TALK.test(it.title)))
    .filter((it) => !seen.has(it.id) && !!seen.add(it.id))
    .sort((a, b) => Number(b.sectionHint === "startups") - Number(a.sectionHint === "startups") || Date.parse(b.published ?? "0") - Date.parse(a.published ?? "0"))
    .slice(0, max);
}

const SYSTEM = `You compile the "Deals and openings" list of Measured Edition, a news site read in India, for readers who run or want to start a company. You get headlines and short summaries from news feeds. Use only what they say.

deals: one entry for each real, newly reported funding round, acquisition or merger, startup IPO step, new venture fund, or shutdown. Indian companies first, then the foreign deals a founder in India would care about; at most 12. One entry per deal, even when several reports carry it.
- company: the company's name as reported.
- kind: funding, acquisition, ipo, fund or shutdown.
- amount: exactly as printed ("$5 million", "₹20 crore"); "" when not given. Never convert or work one out.
- what: at most 14 plain words on what the company does ("makes drones for the armed forces"). No marketing words. "" when the report doesn't say.
An offer, stake or round that is only being weighed, discussed or planned is not a deal, however big: leave it out.
- by: who led the round, or who bought it; "" when not given.

programmes: accelerators, grants, challenges, fellowships and government schemes that someone building a company could apply to or use now; at most 5. Only when the report says it is open or newly announced. Skip any whose deadline has passed.
- name; what: at most 18 plain words on what it gives and to whom; deadline: as printed, "" when not given.

item: the id of the report each entry comes from. Skip opinion, profiles, listicles, weekly round-ups, rumours ("in talks", "may raise") and anything already old. Empty lists are fine.`;

const str = { type: "string" };
const row = (props: Record<string, unknown>) => ({ type: "array", items: { type: "object", additionalProperties: false, required: Object.keys(props), properties: props } });
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["deals", "programmes"],
  properties: {
    deals: row({ item: str, company: str, kind: { type: "string", enum: [...KINDS] }, amount: str, what: str, by: str }),
    programmes: row({ item: str, name: str, what: str, deadline: str }),
  },
};

export interface RawDeals {
  deals: { item: string; company: string; kind: string; amount: string; what: string; by: string }[];
  programmes: { item: string; name: string; what: string; deadline: string }[];
}

/** "Rs 29.06 crore" and "inr 2.41 Crore" the way the rest of the paper prints them. */
const rupees = (s: string) => s.replace(/\b(?:rs\.?|inr)\s*(?=\d)/i, "₹").replace(/\b(crore|lakh|million|billion)\b/gi, (w) => w.toLowerCase());

/** Rows held to their report: a real id, the name and every figure in it, no company twice. */
export function cleanDeals(raw: RawDeals, byAlias: Map<string, FeedItem>): { deals: DealItem[]; programmes: ProgrammeItem[] } {
  const given = (it: FeedItem) => [it.title, it.summary];
  const named = (it: FeedItem, name: string) => given(it).join(" ").toLowerCase().includes(name.toLowerCase());
  const seen = new Set<string>();
  const deals: DealItem[] = [];
  for (const d of raw.deals) {
    const it = byAlias.get(d.item.trim());
    const company = d.company.trim();
    if (!it || !company || !named(it, company) || seen.has(company.toLowerCase()) || !(KINDS as readonly string[]).includes(d.kind)) continue;
    if (TALKS.test(it.title) && !DONE.test(it.title)) continue;
    if (findNumberProblems([d.amount, d.what, d.by].join(" "), given(it)).length) continue;
    // Small amounts slip past the figure check, so an amount must also be printed as given.
    const amount = d.amount.trim();
    const digits = amount.match(/\d[\d,.]*\d|\d/)?.[0];
    if (amount && (!digits || !given(it).join(" ").includes(digits))) continue;
    seen.add(company.toLowerCase());
    deals.push({ company, kind: d.kind as DealItem["kind"], ...(amount ? { amount: rupees(amount) } : {}), what: d.what.trim(), ...(d.by.trim() ? { by: d.by.trim() } : {}), url: it.link, outlet: it.outlet });
  }
  const programmes: ProgrammeItem[] = [];
  for (const p of raw.programmes) {
    const it = byAlias.get(p.item.trim());
    const name = p.name.trim();
    if (!it || !name || !p.what.trim() || seen.has(name.toLowerCase())) continue;
    if (findNumberProblems([p.name, p.what, p.deadline].join(" "), given(it)).length) continue;
    seen.add(name.toLowerCase());
    programmes.push({ name, what: p.what.trim(), ...(p.deadline.trim() ? { deadline: p.deadline.trim() } : {}), url: it.link, outlet: it.outlet });
  }
  return { deals: deals.slice(0, 12), programmes: programmes.slice(0, 5) };
}

export async function dealsPanel(items: FeedItem[], today: string, meter: CostMeter): Promise<StartupsPanel | undefined> {
  const cands = dealCandidates(items);
  if (!cands.length) return undefined;
  const byAlias = new Map(cands.map((it, i) => [`d${i}`, it]));
  const req: JsonRequest = {
    customId: "deals",
    model: WRITER_MODEL,
    system: SYSTEM,
    user: `Today is ${today}.\n\nREPORTS\n${[...byAlias].map(([a, it]) => `${a} [${it.outlet}, ${it.published?.slice(0, 10) ?? "undated"}] ${it.title}\n   ${it.summary.slice(0, 400)}`).join("\n")}\n\nCompile the lists.`,
    schema: SCHEMA,
    effort: "low",
    maxTokens: 6000,
  };
  const r = await callJson<RawDeals>(req, meter);
  if (!r.ok) {
    log(`deals: ${r.error}`);
    return undefined;
  }
  const { deals, programmes } = cleanDeals(r.data, byAlias);
  log(`deals: ${deals.length} of ${r.data.deals.length} deals and ${programmes.length} of ${r.data.programmes.length} programmes kept, from ${cands.length} reports`);
  return deals.length || programmes.length ? { fetchedAt: new Date().toISOString(), deals, programmes } : undefined;
}
