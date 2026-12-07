// Headlines from outlets that publish in other languages (Hindi, Tamil, Bengali, German, French…),
// put into English before anything else sees them. Everything downstream works on English
// headlines: grouping reports into events, the editor's menu, the search for other reports of a
// story, the under-reported check. The original headline is kept (FeedItem.originalTitle) and the
// writer reads the article itself in its own language.
//
// Cost: titles only, about 40 tokens in and 20 out each, in requests of 120, through the batch
// API (half price): roughly $0.10 for 500 headlines with Sonnet.
import { LANGUAGE_NAMES } from "../config/languages.ts";
import type { FeedItem } from "./feeds.ts";
import { type CostMeter, type JsonRequest, WRITER_MODEL, callJson, runBatch } from "./llm.ts";
import { log } from "./util.ts";

export const LANGUAGES = LANGUAGE_NAMES;

export const languageName = (code: string | undefined) => (code ? LANGUAGES[code] ?? code : undefined);

/** Items in a language other than English. */
export const isForeign = (it: Pick<FeedItem, "lang">) => !!it.lang && it.lang !== "en";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "en"],
        properties: { id: { type: "string" }, en: { type: "string" } },
      },
    },
  },
};

const SYSTEM = `You translate news headlines into English for an Indian news site's editors. For each headline give a faithful English headline in plain news style: sentence case, present tense where the original uses it, every name, place, number and unit kept exactly (₹, crore and lakh stay as they are), no facts added or dropped, no opinion softened or sharpened. Write proper names in their usual English spelling (Siddaramaiah, Thiruvananthapuram, Bundestag). If an item is not a news headline (an advertisement, a horoscope, a page title), translate it anyway. Return every id.`;

export const CHUNK = 120;

/** One request per chunk of headlines; ids are short aliases (t0, t1…) to save tokens. */
export function translationRequests(items: FeedItem[], chunk = CHUNK): { reqs: JsonRequest[]; alias: Map<string, string> } {
  const alias = new Map<string, string>();
  const reqs: JsonRequest[] = [];
  for (let start = 0; start < items.length; start += chunk) {
    const part = items.slice(start, start + chunk);
    const lines = part.map((it, i) => {
      const a = `t${(start + i).toString(36)}`;
      alias.set(a, it.id);
      return `${a} [${languageName(it.lang)}] ${it.title}`;
    });
    reqs.push({
      customId: `translate_${start / chunk}`,
      model: WRITER_MODEL,
      system: SYSTEM,
      user: `HEADLINES (id [language] headline)\n${lines.join("\n")}\n\nTranslate each into English.`,
      schema: SCHEMA,
      effort: "low",
      maxTokens: 64 * part.length + 1000,
    });
  }
  return { reqs, alias };
}

/** Puts the English headlines in place, keeping each original; items left untranslated are dropped. */
export function applyTranslations(items: FeedItem[], english: Map<string, string>): FeedItem[] {
  return items.flatMap((it) => {
    const en = english.get(it.id)?.trim();
    if (!en) return [];
    return [{ ...it, originalTitle: it.title, title: en }];
  });
}

/**
 * English headlines for the given items, by item id. Uses the batch API until the deadline (then
 * direct calls for what's left, see runBatch); never throws: a failed chunk's items are simply
 * left out of today's menu.
 */
export async function translateTitles(
  items: FeedItem[],
  meter: CostMeter,
  opts: { batch: boolean; deadline: Date; stateFile?: string },
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!items.length) return out;
  const { reqs, alias } = translationRequests(items);
  type Res = { items: { id: string; en: string }[] };
  let results: Map<string, { ok: true; data: Res } | { ok: false; error: string }>;
  try {
    results = opts.batch
      ? await runBatch<Res>(reqs, meter, { deadline: opts.deadline, stateFile: opts.stateFile, pollMs: 15_000 })
      : new Map(await Promise.all(reqs.map(async (r) => [r.customId, await callJson<Res>(r, meter)] as const)));
  } catch (e) {
    // The edition goes ahead in English only rather than not at all.
    log(`translate: failed (${(e as Error)?.message ?? e}); no headlines in other languages today`);
    return out;
  }
  for (const r of reqs) {
    const res = results.get(r.customId);
    if (!res?.ok) {
      log(`translate: ${r.customId} failed (${res ? res.error : "missing"})`);
      continue;
    }
    for (const t of res.data.items) {
      const id = alias.get(t.id.trim());
      if (id && t.en.trim()) out.set(id, t.en.trim());
    }
  }
  log(`translate: ${out.size}/${items.length} headlines in English`);
  return out;
}
