import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeed } from "../pipeline/feeds.ts";
import { findAiTells } from "../pipeline/style.ts";
import { isJunkImage, rankCandidates } from "../pipeline/images.ts";
import { imageSize } from "../pipeline/enrich.ts";
import { cleanSlate } from "../pipeline/editor.ts";
import type { Source } from "../config/sources.ts";
import type { FeedItem } from "../pipeline/feeds.ts";

const src: Source = { id: "t", outlet: "Test Times", url: "x", region: "india", section: "india", leaning: "centre" };

test("parseFeed: RSS 2.0 with media:content picks widest image, strips html, drops linkless", () => {
  const xml = `<?xml version="1.0"?><rss xmlns:media="http://search.yahoo.com/mrss/"><channel>
  <item><title>Monsoon &amp; floods hit Assam</title><link>https://ex.com/a</link>
    <description><![CDATA[<p>Heavy <b>rain</b> fell.</p>]]></description><pubDate>Mon, 23 Nov 2026 10:00:00 GMT</pubDate>
    <media:content url="https://ex.com/s.jpg" width="300" medium="image"/><media:content url="https://ex.com/l.jpg" width="1200" medium="image"/></item>
  <item><title>No link here</title></item></channel></rss>`;
  const items = parseFeed(xml, src);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Monsoon & floods hit Assam");
  assert.equal(items[0].summary, "Heavy rain fell.");
  assert.equal(items[0].image, "https://ex.com/l.jpg");
  assert.equal(items[0].published, "2026-11-23T10:00:00.000Z");
});

test("parseFeed: Atom and RDF", () => {
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom story here today</title><link rel="alternate" href="https://ex.com/atom"/><updated>2026-11-23T10:00:00Z</updated><summary>Sum</summary></entry></feed>`;
  assert.equal(parseFeed(atom, src)[0].link, "https://ex.com/atom");
  const rdf = `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/"><item><title>RDF story</title><link>https://ex.com/rdf</link></item></rdf:RDF>`;
  assert.equal(parseFeed(rdf, src)[0].link, "https://ex.com/rdf");
  assert.deepEqual(parseFeed("not xml at all <<<", src), []);
});

test("findAiTells flags machine-ish phrasing, passes wire copy, ignores quotes", () => {
  assert.ok(findAiTells("The decision comes amid rising prices.").includes("amid"));
  assert.ok(findAiTells("This underscores the need for reform.").includes("underscores"));
  assert.ok(findAiTells("It was a stark reminder of the risks.").includes("a stark reminder"));
  assert.ok(findAiTells("It remains to be seen whether talks resume.").includes("it remains to be seen"));
  assert.ok(findAiTells("A — b — c in one paragraph.").includes("multiple em dashes in one paragraph"));
  assert.ok(findAiTells("This is not just a policy change, but a shift.").includes("not just X, but Y"));
  const clean = "Police in Bengaluru arrested two men on Monday after a fire at a warehouse in Peenya killed three workers, officials said.\nThe fire broke out at about 2 a.m.";
  assert.deepEqual(findAiTells(clean), []);
  assert.deepEqual(findAiTells('The minister said the bill was "historic".'), []);
});

test("image ranking drops logos and prefers og/wider", () => {
  assert.ok(isJunkImage("https://ex.com/static/logo.png"));
  assert.ok(isJunkImage("https://ex.com/images/default-share.jpg"));
  assert.ok(!isJunkImage("https://ex.com/2026/11/23/flood-assam.jpg"));
  const r = rankCandidates([
    { url: "https://ex.com/rss.jpg", outlet: "A", sourceUrl: "u", from: "rss" },
    { url: "https://ex.com/logo.png", outlet: "B", sourceUrl: "u", from: "og" },
    { url: "https://ex.com/og.jpg", outlet: "C", sourceUrl: "u", from: "og" },
    { url: "https://ex.com/og.jpg", outlet: "C", sourceUrl: "u", from: "og" },
  ]);
  assert.deepEqual(r.map((c) => c.url), ["https://ex.com/og.jpg", "https://ex.com/rss.jpg"]);
});

test("imageSize reads PNG and JPEG headers", () => {
  const png = new Uint8Array(32);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  new DataView(png.buffer).setUint32(16, 1200);
  new DataView(png.buffer).setUint32(20, 675);
  assert.deepEqual(imageSize(png), { width: 1200, height: 675 });
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x02, 0xa3, 0x04, 0xb0, 3]);
  assert.deepEqual(imageSize(jpg), { width: 1200, height: 675 });
});

test("cleanSlate removes unknown ids, dedupes items across stories, renumbers, fixes leads", () => {
  const items = new Map([["a", {} as never], ["b", {} as never], ["c", {} as never]]);
  const s = cleanSlate(
    {
      stories: [
        { key: "x", section: "india", rank: 2, lead: false, workingHeadline: "", angle: "", itemIds: ["a", "zzz"], contested: false, videoId: "v:nope" },
        { key: "y", section: "world", rank: 1, lead: true, workingHeadline: "", angle: "", itemIds: ["b", "a"], contested: true, videoId: "" },
        { key: "z", section: "india", rank: 3, lead: false, workingHeadline: "", angle: "", itemIds: ["zzz"], contested: false, videoId: "" },
      ],
    },
    items,
    new Set(),
  );
  // y (rank 1) claims b and a; x then has no unused known items; z has none at all.
  assert.deepEqual(s.stories.map((x) => [x.key, x.rank, x.itemIds.join(), x.lead, x.videoId]), [["y", 1, "b,a", true, ""]]);
});

test("cleanSlate never makes a city story a lead, even when marked or needed to fill", () => {
  const items = new Map(["a", "b", "c", "d", "e"].map((k) => [k, {} as never]));
  const pick = (key: string, section: string, rank: number, lead: boolean, id: string) =>
    ({ key, section, rank, lead, workingHeadline: "", angle: "", itemIds: [id], contested: false, videoId: "" }) as never;
  const s = cleanSlate(
    {
      stories: [
        pick("delhi-metro", "delhi", 1, true, "a"),
        pick("kochi-port", "kochi", 2, false, "b"),
        pick("budget", "india", 3, true, "c"),
        pick("summit", "world", 4, false, "d"),
        pick("rates", "business", 5, false, "e"),
      ],
    },
    items,
    new Set(),
  );
  const leads = s.stories.filter((x) => x.lead).map((x) => x.key);
  assert.deepEqual(leads, ["budget", "summit", "rates"]);
  assert.ok(s.stories.some((x) => x.key === "delhi-metro"), "the city story is kept, just not as a lead");
});

test("batch custom ids satisfy the API pattern", async () => {
  const { storyCustomId } = await import("../pipeline/writer.ts");
  for (const key of ["india-nepal-package", "x".repeat(80), "a-b_c"]) assert.match(storyCustomId(key), /^[a-zA-Z0-9_-]{1,64}$/);
});

test("pictures from hosts that block embedding are never chosen", () => {
  assert.ok(isJunkImage("https://c.ndtvimg.com/2026-11/abc.jpg"));
});

test("feed hardening: bad entities, lowercase pubdate, dedupe keeps real query params", async () => {
  const { decodeEntities } = await import("../pipeline/util.ts");
  const { dedupeKey } = await import("../pipeline/feeds.ts");
  assert.equal(decodeEntities("a &#99999999; b &#x110000; c"), "a &#99999999; b &#x110000; c");
  const xml = `<rss><channel><item><title>Lowercase date tag story</title><link>https://ex.com/z</link><pubdate>Mon, 23 Nov 2026 10:00:00 +0530</pubdate></item></channel></rss>`;
  assert.equal(parseFeed(xml, src)[0].published, "2026-11-23T04:30:00.000Z");
  assert.notEqual(dedupeKey("https://pib.gov.in/P.aspx?PRID=1"), dedupeKey("https://pib.gov.in/P.aspx?PRID=2"));
  assert.equal(dedupeKey("https://ex.com/a?utm_source=x&at_medium=rss#top"), "https://ex.com/a");
});

test("style check: word boundaries and single quotes", () => {
  assert.deepEqual(findAiTells("Farm incomes as reported by the survey rose 4%. The outcomes as listed were mixed."), []);
  assert.deepEqual(findAiTells("He called the ruling ‘unprecedented’ and asked ‘why now?’ in a speech."), []);
  assert.ok(findAiTells("The ruling comes as farmers protest.").includes("comes as"));
  assert.ok(findAiTells("It was unprecedented.").includes("unprecedented"));
});

test("robots.txt: Google News bars /rss/ for every reader; an allowed path and our own agent's group work", async () => {
  const { parseRobots, robotsAllows } = await import("../pipeline/robots.ts");
  const google = "User-agent: *\nDisallow: /\nAllow: /$\nAllow: /topics/\n\nUser-agent: Googlebot\nDisallow: /\n";
  const rules = parseRobots(google);
  assert.equal(robotsAllows(rules, "https://news.google.com/rss/search?q=india"), false);
  const site = parseRobots("User-agent: *\nDisallow: /search\n\nUser-agent: MeasuredEditionReader\nDisallow: /private/\n");
  assert.equal(robotsAllows(site, "https://ex.com/feed/"), true);
  assert.equal(robotsAllows(site, "https://ex.com/search?q=x"), false);
  assert.equal(robotsAllows(site, "https://ex.com/private/a"), false);
});

test("no source is fetched from a site whose robots.txt we know bars it", async () => {
  const { SOURCES } = await import("../config/sources.ts");
  const barred = SOURCES.filter((s) => /^https:\/\/news\.google\.com\//.test(s.url) || /reddit\.com\//.test(s.url));
  assert.deepEqual(barred.map((s) => s.id), []);
});

test("every feed's outlet has an owner and a tier; the Times group, Adani's NDTV and Reliance's News18 only corroborate", async () => {
  const { SOURCES, outletInfo } = await import("../config/sources.ts");
  const missing = [...new Set(SOURCES.map((s) => s.outlet))].filter((o) => !outletInfo(o));
  assert.deepEqual(missing, []);
  for (const o of ["The Times of India", "The Economic Times", "Filmfare", "NDTV", "News18"]) assert.equal(outletInfo(o)?.tier, "corroborate", o);
  assert.equal(outletInfo("The Times of India")?.owner, outletInfo("The Economic Times")?.owner);
  assert.equal(outletInfo("Press Trust of India")?.tier, "wire");
  const ids = SOURCES.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, "feed ids are unique");
  for (const gone of ["toi-india", "ndtv-top", "firstpost-india", "organiser"]) assert.ok(!ids.includes(gone), gone);
});

test("the Kolkata Telegraph is not given the UK Telegraph's label", async () => {
  const { leaningFor } = await import("../config/sources.ts");
  assert.equal(leaningFor("The Telegraph"), "centre-left");
  assert.equal(leaningFor("The Telegraph (UK)"), "centre-right");
  assert.equal(leaningFor("Scroll"), "centre-left");
});

test("robots.txt: pages and feeds obey the rules for every reader and for our own agent, not other agents'", async () => {
  const { parseRobots, robotsAllows } = await import("../pipeline/robots.ts");
  const txt = "User-agent: *\nDisallow: /search\n\nUser-agent: Claude-User\nUser-agent: anthropic-ai\nDisallow: /\n";
  assert.equal(robotsAllows(parseRobots(txt), "https://ex.com/news/a"), true);
  assert.equal(robotsAllows(parseRobots(txt), "https://ex.com/search?q=a"), false);
});

test("news sitemaps: titles, Indian times mislabelled as UTC, host rewrite, path and headline filters", async () => {
  const { parseSitemap } = await import("../pipeline/feeds.ts");
  const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
  <url><loc>https://thewirenews.in/politics/delhi-vote-roll</loc><news:news><news:publication_date>2026-11-25T23:13:33+00:00</news:publication_date><news:title><![CDATA[Delhi Voter Roll: 44 Lakh May Be Left Out]]></news:title></news:news></url>
  <url><loc>https://thewirenews.in/sport/cricket-score</loc><news:news><news:publication_date>2026-11-25T20:00:00+00:00</news:publication_date><news:title>Cricket score today</news:title></news:news></url>
  <url><loc>https://thewirenews.in/politics/bihar-cabinet-expansion-today</loc><lastmod>2026-11-25T10:00:00+05:30</lastmod></url>
  </urlset>`;
  const base = { ...src, kind: "sitemap" as const, outlet: "The Wire", host: ["thewirenews.in", "thewire.in"] as [string, string], times: "ist-as-utc" as const, path: /^\/politics\// };
  const { items, children } = parseSitemap(xml, base);
  assert.deepEqual(children, []);
  assert.deepEqual(items.map((i) => [i.title, i.link, i.published]), [
    ["Delhi Voter Roll: 44 Lakh May Be Left Out", "https://thewire.in/politics/delhi-vote-roll", "2026-11-25T17:43:33.000Z"],
    // No news:title: the headline comes from the link's last part.
    ["Bihar cabinet expansion today", "https://thewire.in/politics/bihar-cabinet-expansion-today", "2026-11-25T04:30:00.000Z"],
  ]);
  assert.equal(items[0].summary, "");
  const delhiOnly = parseSitemap(xml, { ...base, match: /\bDelhi\b/ }).items;
  assert.deepEqual(delhiOnly.map((i) => i.title), ["Delhi Voter Roll: 44 Lakh May Be Left Out"]);
  const index = `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc><![CDATA[https://www.ptinews.com/sitemaps/pti-sitemap-2026-11-25.xml]]></loc></sitemap><sitemap><loc>https://www.ptinews.com/sitemaps/pti-sitemap-2026-11-24.xml</loc></sitemap></sitemapindex>`;
  assert.deepEqual(parseSitemap(index, base).children, ["https://www.ptinews.com/sitemaps/pti-sitemap-2026-11-25.xml", "https://www.ptinews.com/sitemaps/pti-sitemap-2026-11-24.xml"]);
});

test("feeds whose times carry no offset are read as Indian time; items carry the outlet's tier and owner", () => {
  const xml = `<rss><channel><item><title>RBI to conduct repo auction on Friday</title><link>https://www.rbi.org.in/a</link><pubDate>Wed, 25 Nov 2026 19:20:00</pubDate></item></channel></rss>`;
  const [it] = parseFeed(xml, { ...src, outlet: "Reserve Bank of India", times: "ist" });
  assert.equal(it.published, "2026-11-25T13:50:00.000Z");
  assert.equal(it.tier, "primary");
  assert.equal(it.owner, "Reserve Bank of India");
  const [toi] = parseFeed(xml, { ...src, outlet: "The Times of India", path: /^\/a$/ });
  assert.equal(toi.tier, "corroborate");
  assert.deepEqual(parseFeed(xml, { ...src, path: /^\/mumbai\// }), []);
});

test("cleanSlate: a story never leads with a corroborate-only outlet, one owner gives at most two items, all-corroborate stories go", () => {
  const it = (outlet: string, tier: string, owner: string) => ({ outlet, tier, owner }) as never;
  const items = new Map([
    ["toi1", it("The Times of India", "corroborate", "Times")],
    ["toi2", it("The Times of India", "corroborate", "Times")],
    ["et1", it("The Economic Times", "corroborate", "Times")],
    ["hindu", it("The Hindu", "core", "Hindu")],
    ["ndtv", it("NDTV", "corroborate", "Adani")],
    ["pti", it("Press Trust of India", "wire", "PTI")],
  ]);
  const pick = (key: string, rank: number, itemIds: string[]) =>
    ({ key, section: "india", rank, lead: false, workingHeadline: "", angle: "", itemIds, contested: false, videoId: "" }) as never;
  const s = cleanSlate({ stories: [pick("a", 1, ["toi1", "toi2", "et1", "hindu"]), pick("b", 2, ["ndtv"]), pick("c", 3, ["pti"])] }, items, new Set());
  assert.deepEqual(s.stories.map((x) => [x.key, x.itemIds.join()]), [["a", "hindu,toi1,toi2"], ["c", "pti"]]);
});

test("budget: items are sampled across the whole window, per owner and section; a corroborate outlet gets 4 per city", async () => {
  const { budgetItems, windowHours } = await import("../pipeline/budget.ts");
  const now = Date.parse("2026-11-26T00:00:00Z");
  const mk = (n: number, o: Partial<FeedItem>) =>
    Array.from({ length: n }, (_, i) => ({ id: `${o.owner}-${o.sectionHint}-${i}`, published: new Date(now - i * 3600_000).toISOString(), tier: "core", region: "india", sectionHint: "india", ...o }) as FeedItem);
  const items = [
    ...mk(40, { owner: "Hindu" }),
    ...mk(20, { owner: "Times", tier: "corroborate", region: "delhi", sectionHint: "delhi" }),
    ...mk(20, { owner: "HT", region: "delhi", sectionHint: "delhi" }),
  ];
  const kept = budgetItems(items);
  const hindu = kept.filter((i) => i.owner === "Hindu");
  assert.equal(hindu.length, 16);
  // Not just the newest 16: the oldest hours of the window are represented too.
  assert.ok(hindu.some((i) => Date.parse(i.published!) <= now - 30 * 3600_000));
  assert.equal(kept.filter((i) => i.owner === "Times").length, 4);
  assert.equal(kept.filter((i) => i.owner === "HT").length, 10);
  // The window reaches back to the last gather (less an hour's overlap), within 26 to 50 hours.
  assert.equal(windowHours(now - 24 * 3600_000, now), 26);
  assert.equal(windowHours(now - 30 * 3600_000, now), 31);
  assert.equal(windowHours(now - 90 * 3600_000, now), 50);
  assert.equal(windowHours(undefined, now), 26);
});

test("a headline-only wire item gets the full text of its word-for-word republication, and the copy leaves the menu", async () => {
  const { linkRepublished } = await import("../pipeline/feeds.ts");
  const base = { tier: "core", region: "india", sectionHint: "india", summary: "" };
  const items = [
    { ...base, id: "p", sourceId: "pti-india", outlet: "Press Trust of India", title: "Allahabad HC adjourns hearing in Saharanpur mosque case till Dec 9", link: "https://www.ptinews.com/story/national/x/1", pages: false },
    { ...base, id: "t", sourceId: "theprint", outlet: "ThePrint", title: "Allahabad HC adjourns hearing in Saharanpur mosque case till Dec 9", link: "https://theprint.in/india/x/2", pages: true },
    { ...base, id: "o", sourceId: "theprint", outlet: "ThePrint", title: "ThePrint's own report on the Delhi voter roll", link: "https://theprint.in/india/y/3", pages: true },
    { ...base, id: "s", sourceId: "pti-india", outlet: "Press Trust of India", title: "Short title", link: "https://www.ptinews.com/story/national/z/4", pages: false },
  ] as FeedItem[];
  const out = linkRepublished(items);
  assert.deepEqual(out.map((i) => [i.id, i.alt ?? ""]), [["p", "https://theprint.in/india/x/2"], ["o", ""], ["s", ""]]);
});

test("coverage search: a focused GDELT query from a headline, known outlets only, and a page must be about the story", async () => {
  const { gdeltQuery, outletForUrl, relevant } = await import("../pipeline/coverage.ts");
  assert.equal(gdeltQuery("Delhi SIR: Nearly 44 lakh voters may remain excluded from final roll as claims phase ends"), '"Delhi" "SIR" "44 lakh" voters excluded final sourcelang:english');
  assert.equal(outletForUrl("https://www.deccanherald.com/india/x"), "Deccan Herald");
  assert.equal(outletForUrl("https://economictimes.indiatimes.com/news/x"), "The Economic Times");
  assert.equal(outletForUrl("https://some-content-farm.example/x"), undefined);
  assert.ok(relevant("Nearly 44 lakh voters in Delhi may be left off the final roll after the SIR claims phase.", "Delhi SIR: 44 lakh voters may be excluded"));
  assert.ok(!relevant("The cricket team won by six wickets in Delhi.", "Delhi SIR: 44 lakh voters may be excluded"));
});

test("coverage from our own library: the closest headlines from other outlets, best first", async () => {
  const { matchLibrary } = await import("../pipeline/coverage.ts");
  const lib = [
    { id: "a", outlet: "Outlook", title: "Delhi: 44 lakh voters may be excluded from final roll after SIR", link: "https://o/a", pages: true },
    { id: "b", outlet: "Business Standard", title: "SIR in Delhi: claims phase ends, lakh voters could miss final roll", link: "https://b/b", pages: true },
    { id: "c", outlet: "Deccan Herald", title: "Delhi metro fares to rise from December", link: "https://d/c", pages: true },
    { id: "d", outlet: "Press Trust of India", title: "Delhi SIR: 44 lakh voters may remain excluded from final roll", link: "https://p/d", pages: false },
  ] as FeedItem[];
  const got = matchLibrary("Delhi SIR: Nearly 44 lakh voters may remain excluded from final roll as claims phase ends", lib, new Set(["Press Trust of India"]));
  assert.deepEqual(got.map((i) => i.id).sort(), ["a", "b"]);
});

test("Guardian API results become items carrying the article's full text", async () => {
  const { parseGuardian } = await import("../pipeline/feeds.ts");
  const json = JSON.stringify({ response: { status: "ok", results: [
    { webTitle: "Hostages freed in Colombia", webUrl: "https://www.theguardian.com/world/2026/nov/25/hostages", webPublicationDate: "2026-11-25T18:20:20Z",
      fields: { trailText: "<p>Twelve people were <strong>released</strong>.</p>", bodyText: "Twelve people were released on Tuesday after...", thumbnail: "https://media.guim.co.uk/x/500.jpg" } },
    { webTitle: "No link", webUrl: "", webPublicationDate: "2026-11-25T18:00:00Z", fields: {} },
  ] } });
  const items = parseGuardian(json, { ...src, outlet: "The Guardian", kind: "guardian" });
  assert.equal(items.length, 1);
  assert.equal(items[0].summary, "Twelve people were released.");
  assert.equal(items[0].body, "Twelve people were released on Tuesday after...");
  assert.equal(items[0].image, "https://media.guim.co.uk/x/500.jpg");
  assert.equal(items[0].published, "2026-11-25T18:20:20.000Z");
  assert.equal(items[0].tier, "core");
});

test("no owner is the first source of more than about one story in seven when others can lead", async () => {
  const { spreadFirstSources } = await import("../pipeline/editor.ts");
  const it = (outlet: string, tier: string, owner: string) => ({ outlet, tier, owner }) as never;
  const items = new Map<string, FeedItem>();
  const stories = Array.from({ length: 10 }, (_, i) => {
    items.set(`h${i}`, it("The Hindu", "core", "Hindu"));
    items.set(`t${i}`, it("Hindustan Times", "core", "HT"));
    items.set(`x${i}`, it("The Times of India", "corroborate", "Times"));
    return { key: `s${i}`, rank: i + 1, itemIds: i < 8 ? [`h${i}`, `x${i}`, `t${i}`] : [`h${i}`, `x${i}`] } as never;
  });
  spreadFirstSources(stories, items);
  const firsts = (stories as { itemIds: string[] }[]).map((s) => s.itemIds[0][0]).join("");
  // Hindu leads 3, then HT takes over until it too reaches 3; a corroborate outlet never leads;
  // stories with no other lead-eligible owner keep the Hindu first.
  assert.equal(firsts, "hhhttthhhh");
  assert.deepEqual((stories as { itemIds: string[] }[])[3].itemIds, ["t3", "h3", "x3"]);
});

test("events: reports of one event group together; loose links and stock words don't chain stories", async () => {
  const { groupEvents } = await import("../pipeline/events.ts");
  const t = "2026-11-25T10:00:00Z";
  const it = (id: string, outlet: string, title: string) => ({ id, outlet, title, published: t, region: "india", sectionHint: "india", owner: outlet }) as FeedItem;
  const filler = Array.from({ length: 30 }, (_, i) => it(`f${i}`, `Paper${i}`, `Unrelated report number ${i} about topic${i} and thing${i}`));
  const ev = groupEvents([
    it("a", "The Hindu", "Supreme Court agrees to hear contempt plea against Tamil Nadu over Deepam row"),
    it("b", "Hindustan Times", "SC to hear contempt plea against Tamil Nadu govt in Deepam row"),
    it("c", "Business Standard", "Deepam row: SC agrees to hear contempt plea against Tamil Nadu"),
    it("d", "The Hindu", "Farmer found dead near Katpadi"),
    it("e", "NDTV", "Border Security Force Constable Missing Near Bangladesh Border Found Dead"),
    it("p1", "Press Trust of India", "Kerala govt assures HC on MSC Elsa-3 wreck"),
    it("p2", "Press Trust of India", "Kerala govt assures HC on MSC Elsa-3 wreck"),
    ...filler,
  ]);
  const of = (id: string) => ev.find((e) => e.items.some((x) => x.id === id))!;
  assert.deepEqual(of("a").items.map((x) => x.id).sort(), ["a", "b", "c"]);
  assert.equal(of("a").outlets, 3);
  assert.equal(of("d").items.length, 1, "stock words (found, dead, near) are not a match");
  assert.equal(ev.filter((e) => e.items.some((x) => x.id.startsWith("p"))).flatMap((e) => e.items).length, 1, "one copy of a repeated headline");
});

test("selection: scores rank the edition, sections stay in range, two per saga, accountability floor", async () => {
  const { selectStories, RANGES } = await import("../pipeline/editor.ts");
  const items = new Map<string, FeedItem>();
  let n = 0;
  const cand = (section: string, total: number, extra: Record<string, unknown> = {}) => {
    const id = `x${n++}`;
    items.set(id, { id, outlet: `O${n}`, owner: `O${n}`, tier: "core" } as FeedItem);
    const q = Math.floor(total / 4);
    const scores = { consequence: q + (total % 4 > 0 ? 1 : 0), india: q + (total % 4 > 1 ? 1 : 0), newness: q + (total % 4 > 2 ? 1 : 0), publicInterest: q };
    return { key: id, section, rank: n, lead: false, workingHeadline: id, angle: "", itemIds: [id], contested: false, videoId: "", scores, underCovered: false, saga: "", beat: "other", beyondMetros: false, contextNames: [], ...extra } as never;
  };
  const cands = [
    ...Array.from({ length: 14 }, (_, i) => cand("india", 11 - (i % 6))),
    ...Array.from({ length: 3 }, () => cand("world", 12, { saga: "iran-war" })),
    ...Array.from({ length: 9 }, () => cand("world", 6)),
    cand("india", 2, { beat: "court", beyondMetros: true }),
    cand("india", 1, { beat: "rights" }),
    cand("india", 0, { beat: "press-freedom" }),
    ...Array.from({ length: 3 }, () => cand("sports", 3)),
  ];
  const { stories, reserves } = selectStories(cands, items);
  const count = (sec: string) => stories.filter((s) => s.section === sec).length;
  assert.ok(count("india") <= RANGES.india[1], `india ${count("india")}`);
  assert.equal(stories.filter((s) => s.saga === "iran-war").length, 2);
  assert.ok(stories.some((s) => s.beat === "court") && stories.some((s) => s.beat === "rights") && stories.some((s) => s.beat === "press-freedom"));
  assert.equal(count("sports"), 3, "low scores still fill a section's minimum");
  assert.ok(reserves.length > 0 && reserves.every((r) => !stories.includes(r)));
  const totals = stories.filter((s) => s.section === "world").map((s) => s.scores!.consequence + s.scores!.india + s.scores!.newness + s.scores!.publicInterest);
  assert.deepEqual(totals, [...totals].sort((a, b) => b - a), "best first");
});

test("consistency check: stories that share an item are the same story", async () => {
  const { overlap } = await import("../pipeline/consistency.ts");
  const s = (ids: string[], lead = false) => ({ key: ids[0], itemIds: ids, lead }) as never;
  const o = overlap({ stories: [s(["a", "b"], true), s(["c"], true), s(["d"])] }, { stories: [s(["b", "z"], true), s(["c"]), s(["q"])] });
  assert.deepEqual(o, { leads: 1, leadsOf: 2, stories: 2, storiesOf: 3 });
});

test("copy checks: talk about sources, an outlet named over and over, copying, crowded figures", async () => {
  const { findCopyProblems, copiedRuns, readingGrade } = await import("../pipeline/style.ts");
  const src = "The court on Tuesday asked the state government to file a detailed report on the steps taken to protect the lake from encroachment before the next hearing in January";
  assert.deepEqual(copiedRuns(`Judges asked the state government to file a detailed report on the steps taken to protect the lake from encroachment, officials said.`, [src]).length, 1);
  assert.deepEqual(copiedRuns(`The judges told "the state government to file a detailed report on the steps taken" quickly.`, [src]), [], "quotes are the speaker's words");
  const p = findCopyProblems("According to reports, the plan was approved. The Hindu said. The Hindu added. The Hindu noted. The Hindu said again.", [], ["The Hindu"]);
  assert.ok(p.some((x) => x.startsWith("mentions the sources")) && p.some((x) => x.startsWith("names The Hindu 4 times")));
  assert.ok(findCopyProblems("Prices rose 4.1% in 2024, 5.2% in 2025, 6.3% in 2026, 7 points and 8 states.", [], []).some((x) => x.startsWith("too many figures")));
  assert.deepEqual(findCopyProblems("The minister said the plan would cost ₹400 crore.", [src], ["The Hindu"]), []);
  assert.ok(readingGrade("The cat sat. The dog ran.") < 3 && readingGrade("Institutional constitutional considerations notwithstanding, administrative reorganisation necessitates deliberation.") > 14);
});

test("Wikipedia leads: the first section's paragraphs without styles or references; disambiguation pages give nothing", async () => {
  const { wikiLeadFromHtml, matchPast } = await import("../pipeline/context.ts");
  const page = `<div id="mw-content-text"><div class="mw-content-ltr mw-parser-output"><section id="mwAQ"><p class="mw-empty-elt"></p><table class="infobox"><tr><td>x</td></tr></table><p><b>Jane Doe</b> (<style>.x{font-size:85%}</style>born 1960) is an Indian politician who is the chief minister of Somewhere.<sup class="reference">[1]</sup></p><p>She leads the Example Party, which she founded in 1998 after leaving Congress.</p></section><section><h2>Early life</h2><p>Not this.</p></section></div></div>`;
  const lead = wikiLeadFromHtml(page)!;
  assert.match(lead, /^Jane Doe \(born 1960\) is an Indian politician/);
  assert.match(lead, /Example Party/);
  assert.doesNotMatch(lead, /font-size|\[1\]|Not this/);
  assert.equal(wikiLeadFromHtml(`<div class="mw-parser-output"><p>Mercury may refer to: a planet, an element and many other things here.</p></div>`), undefined);
  const past = [{ date: "2026-11-25", headline: "US set to announce new tariffs on India, China, EU and 13 other economies" }, { date: "2026-11-25", headline: "Heavy rain in Chennai" }];
  assert.deepEqual(matchPast("US proposes tariffs of up to 25% on India and 13 other economies", past).map((p) => p.headline), [past[0].headline]);
});

test("translation: headlines go out in chunks with short ids and come back in place, originals kept", async () => {
  const { translationRequests, applyTranslations } = await import("../pipeline/translate.ts");
  const mk = (id: string, title: string, lang: string): FeedItem => ({ id, sourceId: "s", outlet: "Dainik X", leaning: "centre", region: "india", sectionHint: "india", kind: "rss", tier: "core", owner: "X", title, link: `https://x/${id}`, summary: "", lang });
  const items = [mk("a1", "बेंगलुरु में भारी बारिश, 12 इलाकों में जलभराव", "hi"), mk("b2", "Bundestag beschließt Haushalt 2027", "de"), mk("c3", "சென்னையில் மழை", "ta")];
  const { reqs, alias } = translationRequests(items, 2);
  assert.equal(reqs.length, 2);
  assert.match(reqs[0].user, /t0 \[Hindi\] बेंगलुरु/);
  assert.match(reqs[0].user, /t1 \[German\] Bundestag/);
  assert.match(reqs[1].user, /t2 \[Tamil\]/);
  assert.equal(alias.get("t2"), "c3");
  const out = applyTranslations(items, new Map([["a1", "Heavy rain in Bengaluru floods 12 areas"], ["b2", "Bundestag passes 2027 budget"]]));
  assert.equal(out.length, 2); // the untranslated one is left out
  assert.equal(out[0].title, "Heavy rain in Bengaluru floods 12 areas");
  assert.equal(out[0].originalTitle, "बेंगलुरु में भारी बारिश, 12 इलाकों में जलभराव");
  assert.equal(out[0].lang, "hi");
});

test("figures in Devanagari, Bengali or Tamil digits count as given", async () => {
  const { figures, findNumberProblems } = await import("../pipeline/style.ts");
  assert.deepEqual(figures("मृतकों की संख्या ४१ हुई, ५८१ गिरफ्तार"), ["41", "581"]);
  assert.deepEqual(figures("১২,০০০ জন"), ["12000"]);
  assert.deepEqual(findNumberProblems("Police arrested 581 people and the toll rose to 41.", ["मृतकों की संख्या ४१ हुई, ५८१ गिरफ्तार"]), []);
});

test("writer sees a foreign-language source's original headline, its translation and its language", async () => {
  const { sourceDocs } = await import("../pipeline/writer.ts");
  const it: FeedItem = { id: "h1", sourceId: "bhaskar", outlet: "Dainik Bhaskar", leaning: "centre", region: "india", sectionHint: "india", kind: "rss", tier: "core", owner: "DB Corp", title: "Rain floods 12 areas of Bhopal", originalTitle: "भोपाल के 12 इलाकों में जलभराव", link: "https://x/h1", summary: "", lang: "hi" };
  const pick = { key: "k", section: "india", rank: 1, lead: false, workingHeadline: "x", angle: "x", itemIds: ["h1"], contested: false, videoId: "" } as const;
  const doc = sourceDocs({ ...pick, itemIds: ["h1"] }, new Map([["h1", it]]), new Map([["h1", { ok: true, status: 200, text: "भोपाल में बारिश" }]]));
  assert.match(doc, /language="Hindi"/);
  assert.match(doc, /TITLE: भोपाल के 12 इलाकों में जलभराव \(in English: Rain floods 12 areas of Bhopal\)/);
});

test("a foreign-language report isn't called stray just because its page shares no English words", async () => {
  const { strayItems } = await import("../pipeline/repeats.ts");
  const base = { sourceId: "s", leaning: "centre", region: "india", sectionHint: "india", kind: "rss", tier: "core", summary: "" } as const;
  const items = new Map<string, FeedItem>([
    ["a", { ...base, id: "a", outlet: "The Hindu", owner: "H", title: "Odisha hooch toll rises to 41 as police arrest 581", link: "https://a" }],
    ["b", { ...base, id: "b", outlet: "Sambad", owner: "S", title: "Odisha spurious liquor deaths climb to 41; 581 held in crackdown", link: "https://b", lang: "or" }],
    ["c", { ...base, id: "c", outlet: "Dainik Y", owner: "Y", title: "Cricket board names new selection committee chairman today", link: "https://c", lang: "hi" }],
  ]);
  const pick = { key: "k", section: "india", rank: 1, lead: false, workingHeadline: "x", angle: "x", itemIds: ["a", "b", "c"], contested: false, videoId: "" } as const;
  const story = { headline: "Odisha hooch toll rises to 41; 581 arrested", text: "The toll from spurious liquor in Odisha rose to 41 on Sunday and police have arrested 581 people in a statewide crackdown on hooch." };
  assert.deepEqual(strayItems({ ...pick, itemIds: ["a", "b", "c"] }, items, story, () => "ଓଡ଼ିଶାରେ ମଦ"), ["c"]);
});

test("leads: at most two of four on politics, war, crime or disaster, no topic twice, never a city", async () => {
  const { chooseLeads } = await import("../pipeline/editor.ts");
  const s = (key: string, topic: string | undefined, section = "india", lead = true) => ({ key, topic, section, lead }) as never as { key: string; section: "india"; lead: boolean };
  const keys = (xs: { key: string }[]) => xs.map((x) => x.key);
  const day = [s("war", "conflict", "world"), s("war2", "conflict", "world"), s("bill", "politics"), s("fire", "disaster"), s("blr", "society", "bengaluru"), s("gdp", "economy", "business"), s("moon", "science", "science-tech"), s("film", "culture", "entertainment", false)];
  assert.deepEqual(keys(chooseLeads(day)), ["war", "bill", "gdp", "moon"]);
  // Only one light story marked: the best unmarked one comes in before a third heavy story.
  assert.deepEqual(keys(chooseLeads(day.filter((x) => x.key !== "moon"))), ["war", "bill", "gdp", "film"]);
  // Nothing but politics to be had: four leads all the same.
  assert.equal(chooseLeads([1, 2, 3, 4, 5].map((i) => s(`p${i}`, "politics"))).length, 4);
  // Older slates have no topics: the first four marked.
  assert.deepEqual(keys(chooseLeads([s("a", undefined), s("b", undefined, "india", false), s("c", undefined), s("d", undefined), s("e", undefined)])), ["a", "c", "d", "e"]);
});

test("selection: politics and war are capped even when they score highest", async () => {
  const { selectStories, TOPIC_CAPS, RANGES } = await import("../pipeline/editor.ts");
  const items = new Map<string, FeedItem>();
  let n = 0;
  const cand = (section: string, topic: string, score: number) => {
    const id = `t${n++}`;
    items.set(id, { id, outlet: `O${n}`, owner: `O${n}`, tier: "core" } as FeedItem);
    return { key: id, section, topic, rank: n, lead: false, workingHeadline: id, angle: "", itemIds: [id], contested: false, videoId: "", scores: { consequence: score, india: score, newness: score, publicInterest: 0, interest: score }, saga: "", beat: "other" } as never;
  };
  const many = (k: number, section: string, topic: string, score: number) => Array.from({ length: k }, () => cand(section, topic, score));
  const cands = [
    ...many(10, "india", "politics", 3), ...many(3, "india", "society", 1), ...many(3, "india", "economy", 1),
    ...many(8, "world", "conflict", 3), ...many(5, "world", "politics", 3), ...many(4, "world", "science", 1),
    ...many(6, "business", "politics", 3), ...many(6, "business", "companies", 1),
  ];
  const { stories } = selectStories(cands, items);
  const count = (f: (s: (typeof stories)[number]) => boolean) => stories.filter(f).length;
  assert.ok(count((s) => s.topic === "politics") <= TOPIC_CAPS.politics!);
  assert.ok(count((s) => s.topic === "conflict") <= TOPIC_CAPS.conflict!);
  assert.ok(count((s) => s.section === "india" && s.topic === "politics") <= Math.ceil(RANGES.india[1] / 2));
  assert.ok(count((s) => s.section === "india" && s.topic !== "politics") >= 4);
  assert.ok(count((s) => s.section === "world" && s.topic === "science") >= 2);
});

test("revisions are edits: applied wherever the text occurs, short or missing passages ignored", async () => {
  const { applyEdits, buildRevisionRequest } = await import("../pipeline/writer.ts");
  const story = { headline: "Bank raises rate", dek: "It rose amid inflation.", summary: "S.", body: ["Rates rose amid inflation.", "This matters because loans cost more.", "The end."], keyFacts: ["Rates rose amid inflation."], background: "", whatNext: "", perspectives: [], dateline: "", developing: false, tags: [], imageQuery: "bank", imageAlt: "a bank" };
  const { story: out, applied } = applyEdits(story, [
    { find: "Rates rose amid inflation.", replace: "Rates rose as prices climbed." },
    { find: "This matters because loans cost more.", replace: "" },
    { find: "not in the draft", replace: "x" },
    { find: "e", replace: "E" },
  ]);
  assert.equal(applied, 2);
  assert.deepEqual(out.body, ["Rates rose as prices climbed.", "The end."]);
  assert.deepEqual(out.keyFacts, ["Rates rose as prices climbed."]);
  assert.equal(story.body.length, 3, "the draft is left alone");
  const pick = { key: "k", section: "business" } as never;
  assert.doesNotMatch(buildRevisionRequest(pick, story, ["amid"], { docs: "THE SOURCES", withSources: false }).user, /THE SOURCES/);
  assert.match(buildRevisionRequest(pick, story, ["figures no source gives"], { docs: "THE SOURCES", withSources: true }).user, /THE SOURCES/);
});

test("structured article text is read when a page offers it, never when it is for subscribers", async () => {
  const { structuredText } = await import("../pipeline/enrich.ts");
  const { parseHTML } = await import("linkedom");
  const doc = (json: string) => parseHTML(`<html><head><script type="application/ld+json">${json}</script></head><body></body></html>`).document as never;
  assert.equal(structuredText(doc(`{"@graph":[{"@type":"NewsArticle","articleBody":"First line.\nSecond &amp; last."}]}`)), "First line. Second & last.");
  assert.equal(structuredText(doc(`{"@type":"NewsArticle","isAccessibleForFree":"False","articleBody":"Paid text."}`)), undefined);
  assert.equal(structuredText(doc(`{"@type":"NewsArticle","hasPart":{"isAccessibleForFree":false},"articleBody":"Paid text."}`)), undefined);
  assert.equal(structuredText(doc("not json")), undefined);
});

test("deals: rows must match their report; candidates come from startup feeds and business deal news", async () => {
  const { cleanDeals, dealCandidates } = await import("../pipeline/panels/deals.ts");
  const it = (id: string, title: string, extra: Partial<FeedItem> = {}) => ({ id, outlet: "Inc42", tier: "core", sectionHint: "startups", title, summary: "", link: `https://x/${id}`, ...extra }) as FeedItem;
  const a = it("a", "Unmannd raises $5 million led by Speciale");
  const b = it("b", "KleeNest raises $2.4 Mn");
  const got = cleanDeals(
    {
      deals: [
        { item: "d0", company: "Unmannd", kind: "funding", amount: "$5 million", what: "makes drones", by: "Speciale" },
        { item: "d0", company: "unmannd", kind: "funding", amount: "$5 million", what: "", by: "" },
        { item: "d1", company: "KleeNest", kind: "funding", amount: "$24 million", what: "", by: "" },
        { item: "d1", company: "Someone Else", kind: "funding", amount: "", what: "", by: "" },
        { item: "d9", company: "Ghost", kind: "funding", amount: "", what: "", by: "" },
      ],
      programmes: [{ item: "d1", name: "Grant", what: "₹50 lakh for founders", deadline: "" }],
    },
    new Map([["d0", a], ["d1", b]]),
  );
  assert.deepEqual(got.deals.map((d) => [d.company, d.amount, d.by, d.url]), [["Unmannd", "$5 million", "Speciale", "https://x/a"]]);
  // A deal someone is only weighing isn't one; a done deal whose headline looks ahead still is.
  const one = (title: string, company: string, amount: string) =>
    cleanDeals({ deals: [{ item: "d0", company, kind: "funding", amount, what: "", by: "" }], programmes: [] }, new Map([["d0", { id: "z", title, summary: "", link: "https://x/z", outlet: "Mint" } as never]])).deals.map((d) => d.amount);
  assert.deepEqual(one("SMBC to raise Yes Bank stake above 51%: why Japan's banks are eyeing Indian lenders for 1.3 trillion yen", "Yes Bank", "1.3 trillion yen"), []);
  assert.deepEqual(one("Kairus raises INR 2.41 Crore, eyes expansion", "Kairus", "INR 2.41 Crore"), ["₹2.41 crore"]);
  assert.deepEqual(got.programmes, []);
  const c = dealCandidates([a, a, it("p", "A press release", { tier: "corroborate" }), it("m", "Tata buys a stake in a chip maker", { sectionHint: "business" }), it("g", "GST council meets", { sectionHint: "business" })]);
  assert.deepEqual(c.map((x) => x.id), ["a", "m"]);
});

test("health: a board without the Sensex or an empty startups section is reported", async () => {
  const { problemsIn } = await import("../pipeline/health.ts");
  const q = (id: string) => ({ id }) as never;
  const whole = { date: "2026-12-29", stories: [{ section: "startups" }] as never, panels: { weather: { fetchedAt: "", cities: [{}] as never }, markets: { fetchedAt: "", quotes: ["sensex", "nifty50", "sp500", "nasdaq", "usdinr", "gold", "bitcoin"].map(q) } } };
  assert.deepEqual(problemsIn(whole), []);
  const bad = problemsIn({ ...whole, stories: [], panels: { ...whole.panels, markets: { fetchedAt: "", quotes: [q("gold")] } } });
  assert.match(bad[0], /sensex, nifty50/);
  assert.equal(bad.length, 2);
});

test("pages and feeds are decoded in their own charset", async () => {
  const { decodeBody } = await import("../pipeline/util.ts");
  const latin1 = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><rss><title>Ação na Câmara</title></rss>', "latin1");
  assert.match(decodeBody(latin1, "text/xml"), /Ação na Câmara/);
  const fromHeader = Buffer.from("<p>Español</p>", "latin1");
  assert.equal(decodeBody(fromHeader, "text/html; charset=ISO-8859-15"), "<p>Español</p>");
  assert.equal(decodeBody(Buffer.from("<p>हिंदी</p>", "utf8"), "text/html"), "<p>हिंदी</p>");
  assert.equal(decodeBody(Buffer.from("<p>x</p>"), "text/html; charset=nonsense-label"), "<p>x</p>");
});
