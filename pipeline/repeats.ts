// Slate fixes in code, after the editor has chosen (launch review, 1 Dec 2026):
// - repeats: a story whose every report already ran in one of our last seven editions has
//   nothing new (the Canada Bill 21 ruling ran on 28 Nov and again on 1 Dec, same sources);
// - Anthropic: the company whose AI writes this site gets at most one story an edition (seven in
//   eight days before this rule);
// - stray sources: a report about some other event that slipped into a story's group is dropped
//   before it is credited or its picture used.
import fs from "node:fs";
import path from "node:path";
import { keyWords, relevant } from "./coverage.ts";
import type { SlatePick } from "./editor.ts";
import type { FeedItem } from "./feeds.ts";

/** A report's address without tracking parameters, fragment, "www." or a trailing slash. */
export function normUrl(u: string): string {
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "").toLowerCase()}${x.pathname.replace(/\/+$/, "")}`;
  } catch {
    return u.trim();
  }
}

/** Addresses of every report our editions credited in the `days` before `before`: an edition id
 *  ("2026-12-28-pm", which counts that morning's edition) or a date. */
export function pastSourceUrls(editionsDir: string, before: string, days = 7): Set<string> {
  const since = new Date(Date.parse(`${before.slice(0, 10)}T00:00:00Z`) - days * 86400_000).toISOString().slice(0, 10);
  const out = new Set<string>();
  let files: string[] = [];
  try {
    files = fs.readdirSync(editionsDir).filter((f) => f.endsWith(".json"));
  } catch {
    return out;
  }
  for (const f of files) {
    if (f.replace(/\.json$/, "") >= before || f.slice(0, 10) < since) continue;
    try {
      const ed = JSON.parse(fs.readFileSync(path.join(editionsDir, f), "utf8")) as { stories?: { sources?: { url?: string }[] }[] };
      for (const s of ed.stories ?? []) for (const src of s.sources ?? []) if (src.url) out.add(normUrl(src.url));
    } catch {
      /* a damaged edition can't make anything a repeat */
    }
  }
  return out;
}

/** True when every report in the pick already ran: nothing in it is new. */
export function isRepeat(p: SlatePick, items: Map<string, FeedItem>, past: Set<string>): boolean {
  const links = p.itemIds.map((id) => items.get(id)?.link).filter((l): l is string => !!l);
  return links.length > 0 && links.every((l) => past.has(normUrl(l)));
}

export const ABOUT_ANTHROPIC_PICK = /\bAnthropic\b|\bClaude\b/;

/**
 * Replace each pick `bad` rejects with the first reserve from the same section that it accepts
 * (reserves are used up); picks with no such reserve are dropped. Returns the reasons logged.
 */
export function replacePicks(picks: SlatePick[], reserves: SlatePick[], bad: (p: SlatePick, kept: SlatePick[]) => string | undefined): { picks: SlatePick[]; notes: string[] } {
  const out: SlatePick[] = [];
  const notes: string[] = [];
  for (const p of picks) {
    const why = bad(p, out);
    if (!why) {
      out.push(p);
      continue;
    }
    const r = reserves.findIndex((x) => x.section === p.section && !bad(x, out));
    if (r >= 0) {
      const reserve = reserves.splice(r, 1)[0];
      out.push({ ...reserve, rank: p.rank, lead: p.lead && !!reserve.lead });
      notes.push(`${p.key}: ${why}; reserve ${reserve.key} instead`);
    } else notes.push(`${p.key}: ${why}; dropped (no reserve)`);
  }
  return { picks: out, notes };
}

/** Drop repeats of the last week and any Anthropic story after the first. */
export function fixSlate(picks: SlatePick[], reserves: SlatePick[], items: Map<string, FeedItem>, past: Set<string>): { picks: SlatePick[]; notes: string[] } {
  const anthropic = (p: SlatePick) => ABOUT_ANTHROPIC_PICK.test(`${p.workingHeadline} ${p.angle}`);
  return replacePicks(picks, reserves, (p, kept) => {
    if (isRepeat(p, items, past)) return "every report already ran in the last 7 days";
    if (anthropic(p) && kept.some(anthropic)) return "a second Anthropic story";
    return undefined;
  });
}

/**
 * Reports in a story that are about something else. Two signals must agree: few of the report's
 * headline words appear in the story we wrote (under 30%), and its page text, when we have it,
 * doesn't carry our headline's key words. Headlines alone mislead (an opinion piece's headline
 * shares few words with the news), so one signal is never enough. The first report always stays.
 */
export function strayItems(p: SlatePick, items: Map<string, FeedItem>, story: { headline: string; text: string }, pageText: (id: string) => string | undefined): string[] {
  const body = ` ${story.text.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ")} `;
  return p.itemIds.filter((id, i) => {
    if (i === 0) return false;
    const keys = [...new Set(keyWords(items.get(id)?.title ?? ""))];
    if (keys.length < 4) return false;
    const share = keys.filter((k) => body.includes(` ${k}`)).length / keys.length;
    if (share >= 0.3) return false;
    // A report in another language: its page can't share our English words, so its (translated)
    // headline is the only signal; ask for a clearer miss before calling it stray.
    if (items.get(id)?.lang) return share < 0.15;
    const text = pageText(id);
    return !text || !relevant(text, story.headline);
  });
}
