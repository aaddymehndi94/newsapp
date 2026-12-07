// Phrases that make copy read as machine-written or as editorialising. The writer is told to
// avoid them; findAiTells() catches what slips through so the story can be revised once.

export const BANNED_PHRASES = [
  "amid", "amidst", "underscores", "underscoring", "underscored", "a stark reminder", "stark reminder",
  "in a move that", "in a significant move", "in a major development", "it remains to be seen", "only time will tell",
  "delve", "delves", "tapestry", "landscape", "navigate the complexities", "navigating the complexities",
  "pivotal", "paving the way", "paves the way", "a testament to", "testament to", "the move comes as",
  "comes amid", "comes as", "sparked outrage", "sparking outrage", "sent shockwaves", "sending shockwaves",
  "raising questions about", "raises questions about", "highlighting the", "highlights the importance",
  "game-changer", "game changer", "groundbreaking", "unprecedented", "in the wake of", "at the heart of",
  "a slew of", "plethora", "myriad", "bolster", "bolstering", "robust", "seamless", "showcasing", "showcases",
  "furthermore", "moreover", "additionally", "notably", "importantly", "crucially", "interestingly",
  "in conclusion", "overall,", "it is worth noting", "it's worth noting", "it is important to note",
  "marks a significant", "marking a significant", "a significant milestone", "a major milestone",
  "landmark", "historic", "escalating tensions", "growing concerns", "mounting pressure", "heated debate",
];

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Every phrase matches on word boundaries, so "comes as" doesn't fire inside "outcomes as".
const PHRASE_RES = BANNED_PHRASES.map((p) => [p, new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(p)}(?=$|[^\\p{L}\\p{N}])`, "iu")] as const);

/** Text outside quotations: “double”, "straight" and ‘single’ quotes are removed (quotes are the speaker's words). */
function outsideQuotes(text: string): string {
  return text.replace(/“[^”]*”|"[^"]*"|‘[^’]*’/g, " ");
}

/** Returns the banned phrases / patterns found in the text outside quotations (case-insensitive). */
export function findAiTells(text: string): string[] {
  const unquoted = outsideQuotes(text);
  const found = new Set<string>();
  for (const [p, re] of PHRASE_RES) if (re.test(unquoted)) found.add(p);
  // Em-dash habit: more than one em dash in a paragraph.
  for (const para of unquoted.split(/\n+/)) {
    if ((para.match(/—/g) ?? []).length > 1) {
      found.add("multiple em dashes in one paragraph");
      break;
    }
  }
  // "Not just X, but Y" construction.
  if (/\bnot (just|only|merely) [^.]{1,60}, but\b/i.test(unquoted)) found.add("not just X, but Y");
  // Exclamation marks / rhetorical questions.
  if (/!/.test(unquoted)) found.add("exclamation mark");
  if (/\?\s/.test(unquoted + " ")) found.add("rhetorical question");
  return [...found];
}

export const WRITER_STYLE = `
HOW MEASURED EDITION STORIES ARE WRITTEN

Voice: a seasoned wire-service journalist (Reuters, AP, PTI tradition) writing for intelligent readers in India. Calm, exact, plain. The reader should never notice the writing — only the news.

Facts
- Facts about today's event come only from the SOURCE MATERIAL. Never add names, numbers, dates, quotes, causes or consequences that are not in it. No speculation, no predictions of your own.
- The CONTEXT block (our own earlier stories, encyclopedia entries) may be used only for who people and bodies are (a minister's party and post, what a commission does) and for what came before. Never take a fact about today's event from it, and leave out anything in it that the sources contradict.
- Attribute a claim to the person or body who made it: "police said", "the ministry said in a statement", "Gandhi told reporters". Attribute to an outlet only when its own reporting is the news (an exclusive, a document it obtained), and then at most once or twice.
- Never mention the sources as such: no "according to reports", "the full text was not available", "sources said", "the material provided", "reports suggest". If something is unclear, leave it out or say plainly what is not known ("Officials did not say how many…").
- When sources disagree on a fact (a death toll, who said what), say so plainly and attribute each version to whoever gave it (police, the hospital, the ministry), never to "one report" and "another". For official statistics (GDP, inflation, budgets), use the figure the official release gives; if you cannot tell which figure is right, leave it out.
- Quotes: use sparingly, word-for-word from the sources, with the speaker named. Never invent or tidy a quote.
- Sources in other languages (marked language="Hindi", "Tamil", "German"…): read them in the original and write in English. Translate a quote faithfully and keep it close to the original's meaning and tone; when it matters, say the person spoke in that language ("she told reporters in Tamil"). Write names in their usual English spelling. Their facts count like any other source's; their figures are the same figures (write ₹12 lakh as ₹12 lakh, not a converted amount).
- Numbers: keep the units the sources use (lakh, crore, ₹, $). Do not convert currencies, round, or compute new figures (no sums, differences or percentages of your own). Percentages take the % sign (7.9%). At most three figures in a sentence.
- Times and dates: say "on Monday" / "on November 23", not "today" or "yesterday". Each source has its own published date, and its "yesterday", "last week" or "last month" counts from that date, not from the edition's. Name the date or month itself ("on November 30", "in October"); never write "last month", "this month", "last week" or "next week".
- Firsts and records: write that something is the first, the only, a record, or the biggest since some year only when a source says so, and keep that source's exact qualifiers ("the first former Asian head of state", never just "the first head of state"). Never add such a claim from the CONTEXT or from your own knowledge.

Fairness
- Police, ministries, agencies and "government sources" are parties to a story, not referees: report what they say as their account, beside the account of the people they act against.
- Never repeat an unnamed official's characterisation of a named person (motives, character, "possibly to play the victim").
- Never publish anything that could identify a survivor of a sexual offence: no name, relative, address, school, workplace or village. Indian law forbids it.
- An accused person is accused: "police said he...", "who is charged with...". No verdicts before a court gives one.

Originality
- Write entirely in your own words and your own structure. Never copy more than five words in a row from a source outside a direct quote. You are synthesising several reports into one new article.

Balance
- Neutral vocabulary. Prefer descriptive words to labels; when a label is disputed, attribute it ("what the government calls ...").
- Give each side's position in its own terms and at comparable length when a dispute is the story. No verdicts on who is right.
- No adjectives that judge (shocking, controversial, historic, landmark, brutal, stunning) unless inside a quote.

Shape
- First paragraph: the single most important new fact — who did what, where, when — in one sentence of 20–30 words. Count them: never more than 30. Details that don't fit go in later paragraphs.
- Second paragraph: who is affected and how, stated plainly from the sources (never a stock line such as "This matters because…" or "The change matters to…"). Then the details that matter most, then reaction, then context.
- Say who people are the first time they appear (post, party, organisation).
- Plain sentences a 15-year-old could follow: mostly short, one idea each, everyday words; explain any technical or legal term in a few words.
- Paragraphs of one to three sentences. Plain verbs (said, rose, fell, ordered, killed, approved). Concrete nouns. Active voice.
- End on a concrete fact — what happens next, a date, a figure, a quote — never a summary, moral, or reflection.
- British/Indian spelling (organisation, programme, labour). "Bengaluru" for the city.

Never use: amid, underscores, a stark reminder, in a move that, it remains to be seen, delve, landscape (figurative), pivotal, paving the way, a testament to, comes as/comes amid, sparked outrage, sent shockwaves, raising questions, game-changer, groundbreaking, unprecedented (unless quoted), in the wake of, at the heart of, furthermore, moreover, additionally, notably, importantly, crucially, it is worth noting, marks a significant milestone, escalating tensions, growing concerns, mounting pressure. No "not just X, but Y". No rhetorical questions. No exclamation marks. At most one em dash per paragraph.

Fields
- headline: sentence case, present tense, concrete, at most 70 characters, one clause. Says what happened. No clickbait, no puns, no colons unless a speaker is quoted.
- dek: one sentence (at most 30 words) giving the next most important point. Must not repeat the headline.
- summary: two sentences (at most 55 words) for the front page: what happened and the key detail or consequence. Must not repeat the dek word for word.
- body: the article as an array of paragraphs. Length follows the material: 250–400 words when sources are thin, up to 650 when there is real substance. Links are not needed.
- keyFacts: 3–5 short standalone facts (each under 20 words), specific (names, numbers, dates). Facts the body states in passing, not its first paragraph again.
- background: when the assignment says this is a running story, the story so far (shown under that heading; don't start with it): who's who, the two or three decisive earlier events with their dates, and what is new today, in 60–120 words. Otherwise one short paragraph of context a reader new to the subject needs. "" if none is needed. Never repeat the body.
- whatNext: one sentence on the next scheduled step the sources name (a hearing date, a vote, a deadline); "" if they name none.
- perspectives: ONLY when the assignment says contested=true; otherwise []. Two or three entries describing how parties on record frame the story, each with a plain label (e.g. "Government and BJP", "Opposition parties", "Israel", "Hamas"), 1–2 sentences, and the people or outlets the framing comes from. A real position someone holds, never a non-position ("record cited by an outlet"). Incitement or a slur is not a side. Comparable length for each. No verdict.
- dateline: the city or place where the main event happened, uppercase (e.g. "NEW DELHI", "BENGALURU", "WASHINGTON"); "" when unclear or when it happened in many places. Never default to the capital.
- developing: true only if the event itself is still happening as the edition is published (a rescue under way, votes being counted, a fire burning, fighting going on). A court case, debate, inquiry or policy that continues later is not developing: false.
- tags: 2–5 short topic tags (people, places, organisations, topics).
- imageQuery: 2–5 words naming a photographable subject for a fallback photo search on Wikimedia Commons (a person, a building, a place, an object), e.g. "Reserve Bank of India building", "Vidhana Soudha", "Shubman Gill". Never an abstract idea.
- imageAlt: a short neutral description of what a photo for this story would show.
- chart: figures worth a small bar chart, only when the sources print at least three comparable figures for one measure: growth rate by quarter, seats by party, deaths by district, a price over several months. Copy each value exactly as a source prints it (no rounding, no figures of your own) and give each point a short plain label ("Apr–Jun 2026", "BJP", "Kozhikode"). kind "time" for one measure over time, oldest first; "compare" for things side by side, largest first. title names the measure in a few words ("GDP growth, year on year"); unit is "%", "₹ crore", "seats", "deaths" and so on; note names who published the figures ("National Statistics Office"). Three to eight points, all in the same unit, and all measuring the same thing over the same length of time (never a quarter next to a half-year or a year), none part of another (never a total next to its parts, like oilseeds next to groundnut). note is only the publisher's name, a few words, no sentence. When the sources give no such set, use title "", unit "", kind "compare", points [] and note "": most stories have no chart.
`.trim();

// ───────────── part 3: copy checks that send a story back for its one revision ─────────────

/** Talk about the sources themselves, which readers should never see. */
const SOURCE_TALK = /\b(full text|source material|material provided|(the )?material available|in one (report|account|version)?[^.]{0,40}\bin another|depending on the (data|source|report|figures?) used|one (report|outlet|account) (said|put|gave)|another (report|outlet) (said|put|gave)|the sources? (say|said|says|provided|available|gave|give|differ|differed|vary|varied|disagree|disagreed|put|cite|cited)|according to (the )?(sources|reports|media reports|reports in)|(media )?reports (say|said|suggest|suggested|indicate)|it (is|was|has been) reported|were not available in|was not available in the)\b/i;

const words = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").split(/\s+/).filter(Boolean);

/** Runs of `n` or more words a story shares with one of its sources, outside quotations. */
export function copiedRuns(story: string, sources: string[], n = 8): string[] {
  const grams = new Set<string>();
  for (const src of sources) {
    const w = words(outsideQuotes(src));
    for (let i = 0; i + n <= w.length; i++) grams.add(w.slice(i, i + n).join(" "));
  }
  const out: string[] = [];
  const w = words(outsideQuotes(story));
  for (let i = 0; i + n <= w.length; i++) {
    if (!grams.has(w.slice(i, i + n).join(" "))) continue;
    let j = i + n;
    while (j < w.length && grams.has(w.slice(j - n + 1, j + 1).join(" "))) j++;
    out.push(w.slice(i, j).join(" "));
    i = j - 1;
  }
  return out;
}

/** Problems in a story's copy beyond word choice (findAiTells): each becomes a revision note. */
export function findCopyProblems(body: string, sources: string[], outlets: string[]): string[] {
  const found: string[] = [];
  const unquoted = outsideQuotes(body);
  const talk = unquoted.match(SOURCE_TALK);
  if (talk) found.push(`mentions the sources ("${talk[0]}"): attribute to the speaker or leave it out`);
  for (const o of new Set(outlets)) {
    const count = unquoted.split(o).length - 1;
    if (o.length > 3 && count >= 4) found.push(`names ${o} ${count} times: attribute to the people who spoke`);
  }
  // Copying, not shared names: a run of 20+ words, or over a fifth of the story in runs of 8+.
  // A run that is mostly names, titles and figures ("a bench of Justices B V Nagarathna and…")
  // can't be said another way; only prose counts.
  const capital = new Set((unquoted.match(/(?<![.!?]\s)\b(\p{Lu}[\p{L}'’-]*|\d[\d,.]*)/gu) ?? []).map((w) => words(w)[0]).filter(Boolean));
  const copied = copiedRuns(body, sources).filter((run) => {
    const ws = run.split(" ");
    return ws.filter((w) => capital.has(w)).length / ws.length < 0.4;
  });
  const share = copied.reduce((n, c) => n + c.split(" ").length, 0) / Math.max(1, words(unquoted).length);
  const long = copied.filter((c) => c.split(" ").length >= 20);
  if (share > 0.2 || long.length) found.push(`copies a source's wording (${(long.length ? long : copied).slice(0, 2).map((c) => `"${c}"`).join(", ")}): rewrite in your own words`);
  for (const sentence of unquoted.split(/(?<=[.!?])\s+/)) {
    const figures = sentence.match(/\d[\d,.]*/g) ?? [];
    if (figures.length >= 6) {
      found.push(`too many figures in one sentence ("${sentence.slice(0, 60)}…"): split it`);
      break;
    }
  }
  return found;
}

/** Flesch–Kincaid grade of a text (rough syllable count). */
export function readingGrade(text: string): number {
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => /\p{L}/u.test(s)).length || 1;
  const ws = text.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (!ws.length) return 0;
  const syllables = ws.reduce((n, w) => {
    const v = w.toLowerCase().replace(/[^a-z]/g, "").replace(/e$/, "").match(/[aeiouy]+/g);
    return n + Math.max(1, v?.length ?? 1);
  }, 0);
  return Math.round((0.39 * (ws.length / sentences) + 11.8 * (syllables / ws.length) - 15.59) * 10) / 10;
}

/** Stories about the company whose AI writes this site carry a disclosure. */
export const ABOUT_ANTHROPIC = /\bAnthropic\b|\bClaude (AI|chatbot|models?|Opus|Sonnet|Haiku|Code)\b/;
export const DISCLOSURE = "Measured Edition is written and edited with Claude, an AI made by Anthropic.";

// ───────────── claims a reader can check: relative dates and "first / only / record" ─────────────
// Two errors reached the 1 Dec 2026 edition: a source's "last month" (written in November, so
// October) was repeated in December, and "the first Asian leader tried at the ICC" lost its
// "Asian". Both are cheap to catch without any lookup.

/** Months and weeks counted from a source's own date go stale; "this week" names the edition's week. */
const RELATIVE_DATE = /\b(last|next|earlier this|later this|this) (month|year)\b|\b(last|next) week\b/gi;

/** Relative months, years and weeks in our copy (outside quotes), as one revision note. */
export function findDateProblems(text: string, editionMonth = new Date().getMonth()): string[] {
  const found = new Set<string>();
  for (const m of outsideQuotes(text).matchAll(RELATIVE_DATE)) {
    const phrase = m[0].toLowerCase();
    // "this year" / "last year" only go wrong across New Year: check them in January alone.
    if (/\byear$/.test(phrase) && editionMonth !== 0) continue;
    found.add(phrase);
  }
  if (!found.size) return [];
  return [`relative date (${[...found].map((p) => `"${p}"`).join(", ")}): the sources were written on other days, so name the month or the date they give ("in October", "on October 7"); if they give none, drop the time reference`];
}

/** Ordinal uses of "the first …" that make no claim. */
const ORDINAL = "day|days|time|half|quarter|round|test|match|phase|stage|week|weeks|month|months|year|years|two|three|four|five|six|ten|case|cases|hearing|session|innings|game|games|set|leg|batch|step|part|instalment|tranche|edition|season|draft|reading|list|page|wave|dose|semester|term|over|overs|hour|hours|minute|minutes|bench|chapter|episode";
const SUPER = "first|only|largest|biggest|highest|lowest|longest|oldest|youngest|deadliest|worst";
const CLAIM = new RegExp(
  String.raw`\b(?:first[- ]ever|for the first time|(?:is|was|be|become|became|becomes|marks|marked) the (?:${SUPER})\b|the first (?!(?:${ORDINAL})\b)[\p{L}-]+(?: [\p{L}-]+){0,4} (?:to|since|ever|in history|of its kind)\b|the only [\p{L}-]+(?: [\p{L}-]+){0,3} (?:to|in|of)\b|(?:a|new) record\b|record[- ](?:high|low|levels?)|all-time (?:high|low)|(?:largest|biggest|highest|lowest|longest|worst|deadliest|fastest|strongest|weakest)\b[^.;]{0,30}\b(?:ever|since|in history|on record|in \d+ years|of all time))`,
  "giu",
);
const KEYWORD = new RegExp(String.raw`\b(${SUPER}|record|all-time|fastest|strongest|weakest)\b`, "i");
const FILLER = new Set("a an the of to in on at for by its his her their this that such and is was be as with from into than also it".split(" "));
/** Words a source may put next to a claim that narrow it ("first Asian", "only woman"). */
const QUALIFIER = /^(woman|women|female|male|sitting|serving|private|privately|commercial|solo|foreign|domestic|non|elected|black|indigenous|dalit|tribal|state|regional|national|global|indian|asian|african|european|arab|muslim|hindu|christian|sikh)$/;

const claimWords = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}' -]+/gu, " ").split(/[\s-]+/).filter(Boolean);

/**
 * "First / only / record / biggest since" claims in our copy that no source makes, or that drop a
 * qualifier a source gives (a capitalised word or a word like "woman" right after the keyword).
 * Sources should include everything the writer was given (reports and context).
 */
export function findClaimProblems(text: string, sources: string[]): string[] {
  const problems: string[] = [];
  const srcWords = sources.map((s) => {
    const raw = s.replace(/[‘’]/g, "'").split(/[\s-]+/).filter(Boolean);
    return raw.map((w) => ({ w: w.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, ""), cap: /^\p{Lu}/u.test(w.replace(/^[^\p{L}\p{N}]+/u, "")) })).filter((x) => x.w);
  });
  for (const sentence of outsideQuotes(text).split(/(?<=[.!?])\s+/)) {
    CLAIM.lastIndex = 0;
    const m = CLAIM.exec(sentence);
    if (!m) continue;
    const ours = claimWords(sentence);
    const oursSet = new Set(ours);
    const kwMatch = KEYWORD.exec(m[0]);
    const kw = (kwMatch?.[1] ?? "first").toLowerCase();
    const kwAt = ours.indexOf(kw, Math.max(0, ours.length - claimWords(sentence.slice(m.index)).length));
    const after = ours.slice(kwAt + 1).filter((w) => !FILLER.has(w)).slice(0, 3);
    let supported = false;
    let narrower: string | undefined;
    for (const sw of srcWords) {
      for (let i = 0; i < sw.length && !supported; i++) {
        if (sw[i].w !== kw) continue;
        const win = sw.slice(i + 1, i + 9);
        const hits = after.filter((a) => win.some((x) => x.w === a));
        if (after.length && !hits.length) continue;
        const near = win.slice(0, 4);
        const extra = near.filter((x) => !FILLER.has(x.w) && !oursSet.has(x.w) && (x.cap || QUALIFIER.test(x.w)) && !/^\d/.test(x.w));
        if (extra.length) narrower ??= `${kw} ${near.map((x) => x.w).join(" ")}`;
        else supported = true;
      }
      if (supported) break;
    }
    if (supported) continue;
    const snippet = sentence.trim().slice(0, 110);
    problems.push(
      narrower
        ? `"${kw}" claim drops a source's qualifier (a source says "${narrower}…"; we say "${snippet}"): keep the source's exact qualifiers or drop the claim`
        : `"${kw}" claim no source makes ("${snippet}"): drop it, or state it exactly as a source does`,
    );
  }
  return problems;
}

// ───────────── figures, weekdays and stock lines ─────────────

/** Numbers as written ("1,465", "7.9", "92.31"), normalised: commas gone, trailing ".0" gone. */
/** Where each script's digits start (Devanagari ०, Bengali ০, Tamil ௦…): sources in Marathi or
 *  Bengali often print their own digits, and their figures must still count as given. */
const DIGIT_ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xff10];
export const asciiDigits = (text: string) =>
  text.replace(/\p{Nd}/gu, (d) => {
    const cp = d.codePointAt(0)!;
    const z = DIGIT_ZEROS.find((z) => cp >= z && cp < z + 10);
    return z === undefined ? d : String(cp - z);
  });

export function figures(text: string): string[] {
  return (asciiDigits(text).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.0+$/, ""));
}

/**
 * Figures in our copy that appear nowhere in what the writer was given. Small numbers (up to 12,
 * often spelt out in the sources) and dates' days are left alone; anything else must be a figure a
 * source printed, since the writer may not compute new ones.
 */
export function findNumberProblems(text: string, given: string[]): string[] {
  const have = new Set(given.flatMap(figures));
  // "12 lakh" in a source may be "1.2 million" nowhere: compare as printed, plus a few
  // harmless forms ("2026-27" gives 2026 and 27).
  const missing = new Set<string>();
  // Days in dates ("November 30", "30 November") may be worked out from a source's "Monday".
  const M = "January|February|March|April|May|June|July|August|September|October|November|December";
  const undated = outsideQuotes(text).replace(new RegExp(`\\b(${M}) \\d{1,2}\\b|\\b\\d{1,2} (${M})\\b`, "g"), " ");
  for (const n of figures(undated)) {
    if (Number(n) <= 12 || have.has(n)) continue;
    if (/^(19|20)\d\d$/.test(n) && given.some((g) => g.includes(n.slice(2)))) continue;
    missing.add(n);
  }
  if (!missing.size) return [];
  return [`figures no source gives (${[...missing].slice(0, 4).join(", ")}): use only figures the sources print, exactly; never work out new ones`];
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "Sunday, November 28" or "Sunday (November 28)" where November 28 was not a Sunday. */
export function findWeekdayProblems(text: string, editionDate: string): string[] {
  const out: string[] = [];
  const year = Number(editionDate.slice(0, 4));
  const month = Number(editionDate.slice(5, 7)) - 1;
  const re = /\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),?\s*\(?(?:(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December)|(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}))\b/g;
  for (const m of text.matchAll(re)) {
    const day = Number(m[2] ?? m[5]);
    const mon = MONTHS.indexOf((m[3] ?? m[4]).toLowerCase());
    // A month well after the edition's is last year's (a December edition talking of January is next year's).
    const y = mon > month + 1 ? year - 1 : month === 11 && mon === 0 ? year + 1 : year;
    const real = WEEKDAYS[new Date(Date.UTC(y, mon, day)).getUTCDay()];
    if (real !== m[1].toLowerCase()) out.push(`wrong weekday ("${m[0].replace(/[\s(]+$/, "")}": that date is a ${real[0].toUpperCase()}${real.slice(1)}): check the date in the sources and fix the day or the date`);
  }
  return out.slice(0, 1);
}

/** A paragraph that opens with a stock "why it matters" line instead of saying who is affected. */
export function findStockLines(paragraphs: string[]): string[] {
  const stock = paragraphs.find((p) => /^(This|That|It|The [\p{L}-]+(?: [\p{L}-]+){0,4}) (matters|is important|is significant)\b/u.test(p.trim()));
  return stock ? [`stock line ("${stock.trim().slice(0, 60)}…"): say who is affected and how, as plain fact, without "matters"`] : [];
}

/**
 * A chart we can stand behind: three to eight points, every value a figure the sources print,
 * labels given. Anything else is no chart (undefined).
 */
export function checkedChart<T extends { title: string; unit: string; kind: string; points: { label: string; value: number }[]; note: string }>(chart: T | undefined, given: string[]): T | undefined {
  if (!chart || chart.points.length < 3 || chart.points.length > 8 || !chart.title.trim()) return undefined;
  const have = new Set(given.flatMap(figures));
  const norm = (v: number) => String(v).replace(/\.0+$/, "");
  if (!chart.points.every((p) => p.label.trim() && Number.isFinite(p.value) && have.has(norm(Math.abs(p.value))))) return undefined;
  if (new Set(chart.points.map((p) => p.label.trim().toLowerCase())).size !== chart.points.length) return undefined;
  return chart;
}
