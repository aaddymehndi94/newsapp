// Earlier coverage: our own stories on the same subject from the previous two weeks, newest
// first, so a reader of a running story can step back through it (and search engines can follow
// the thread). Matching is on the rarer words two headlines (and their tags) share: words found
// in many headlines ("court", "Delhi", "says") count for nothing.

import type { Edition, Story } from "../types.ts";

const STOP = new Set(
  "about above after again against also among amid amidst back been before being below between both cannot could does doing down during each from further have having into just more most much must news only other over own said same says should since some such than that their them then there these they this those through under until upon very were what when where which while will with within would year years week weeks month months today first last new over after says said".split(" "),
);

/** Bodies in a great many stories: sharing one says nothing about sharing a subject. */
const INSTITUTIONS = new Set(["#lok sabha", "#rajya sabha", "#parliament", "#bjp", "#congress", "#supreme court", "#high court", "#rbi", "#sebi", "#centre", "#india", "#police", "#election commission", "#opposition", "#government", "#us", "#china", "#pakistan"]);

const norm = (w: string) => (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);

/** Key words of a headline and its tags, and which of them are names (capitalised mid-headline, or tags). */
function words(s: Story): { all: Set<string>; names: Set<string>; head: Set<string> } {
  const all = new Set<string>();
  const names = new Set<string>();
  const add = (raw: string, capsAreNames: boolean) => {
    for (const piece of raw.replace(/[’']s\b/g, "").split(/[^\p{L}\p{N}]+/u)) {
      const w = piece.toLowerCase();
      if (!((w.length >= 4 || /^\d{3,}$/.test(w)) && !STOP.has(w))) continue;
      all.add(norm(w));
      if (capsAreNames && /^\p{Lu}/u.test(piece)) names.add(norm(w));
    }
  };
  // The headline's first word is capitalised anyway: it says nothing about being a name.
  const [first, ...rest] = s.headline.split(/\s+/);
  add(first ?? "", false);
  add(rest.join(" "), true);
  const head = new Set(all);
  // A tag is one name however many words it has ("Lok Sabha" is one, not two).
  for (const t of s.tags) {
    add(t, false);
    const tag = t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (tag) {
      all.add(`#${tag}`);
      if (!INSTITUTIONS.has(`#${tag}`)) names.add(`#${tag}`);
    }
  }
  // A capitalised headline word that is part of a tag counts through the tag only.
  for (const t of s.tags) for (const w of t.toLowerCase().split(/[^\p{L}\p{N}]+/u)) names.delete(norm(w));
  return { all, names, head };
}

export interface Related {
  ed: Edition;
  s: Story;
}

/** Builds the lookup once per site build. */
export function relatedIndex(editions: Edition[]): (ed: Edition, s: Story) => Related[] {
  const all: { ed: Edition; s: Story; w: Set<string>; names: Set<string>; head: Set<string> }[] = [];
  for (const ed of editions) for (const s of ed.stories) {
    const k = words(s);
    all.push({ ed, s, w: k.all, names: k.names, head: k.head });
  }
  const df = new Map<string, number>();
  for (const x of all) for (const w of x.w) df.set(w, (df.get(w) ?? 0) + 1);
  // A word in more than ~1% of headlines (at least 4) says little about the subject.
  const common = Math.max(4, Math.ceil(all.length * 0.01));
  const byKey = new Map(all.map((x) => [`${x.ed.id}/${x.s.id}`, x]));
  return (ed, s) => {
    const me = byKey.get(`${ed.id}/${s.id}`);
    if (!me) return [];
    const since = new Date(Date.parse(`${ed.date}T00:00:00Z`) - 14 * 86400_000).toISOString().slice(0, 10);
    const earlier = all.filter((x) => x.ed.date < ed.date && x.ed.date >= since);
    // The editor's running-story id, when both stories have one, is the thread itself.
    if (s.saga) {
      const same = earlier.filter((x) => x.s.saga === s.saga);
      if (same.length) return newestPerEdition(same.map((x) => ({ x, score: 1 })));
    }
    // Otherwise only running stories are linked, and only on two rare names in common
    // (headlines alone tie unrelated stories together too often).
    if (!s.storySoFar) return [];
    const hits: { x: (typeof all)[number]; score: number }[] = [];
    for (const x of earlier) {
      let rare = 0;
      let rareName = 0;
      let rareHead = 0;
      let shared = 0;
      for (const w of me.w) {
        if (!x.w.has(w)) continue;
        shared++;
        if ((df.get(w) ?? 0) > common) continue;
        rare++;
        // Tags alone tie stories that merely mention the same politician.
        if (me.head.has(w) && x.head.has(w)) rareHead++;
        // A rare name in both (Duterte, Quebec, Ramayana) is what ties two stories together.
        if (me.names.has(w) && x.names.has(w)) rareName++;
      }
      if (rareHead >= 1 && rareName >= 2 && shared >= 3) hits.push({ x, score: rare * 2 + shared });
    }
    return newestPerEdition(hits);
  };
}

/** One story per edition (the closest), newest first, at most four. */
function newestPerEdition<T extends { x: { ed: Edition; s: Story }; score: number }>(hits: T[]): Related[] {
  const best = new Map<string, T>();
  for (const h of hits) if (!best.has(h.x.ed.id) || best.get(h.x.ed.id)!.score < h.score) best.set(h.x.ed.id, h);
  return [...best.values()]
    .sort((a, b) => b.x.ed.date.localeCompare(a.x.ed.date))
    .slice(0, 4)
    .map((h) => ({ ed: h.x.ed, s: h.x.s }));
}
