import { test } from "node:test";
import assert from "node:assert/strict";
import { cpcbAqi, last24Mean, latestScan } from "../pipeline/panels/weather.ts";
import { parseIbja, quoteFrom } from "../pipeline/panels/markets.ts";
import { readmeExcerpt } from "../pipeline/panels/tech.ts";
import { weatherWords } from "../site/templates/panels.ts";
import { PanelsSchema } from "../site/schema.ts";

test("CPCB AQI takes the worse of the PM2.5 and PM10 sub-indices", () => {
  assert.deepEqual(cpcbAqi(15, 20), { value: 25, category: "Good" });
  assert.equal(cpcbAqi(60, 50).value, 100);
  assert.equal(cpcbAqi(60, 50).category, "Satisfactory");
  assert.equal(cpcbAqi(100, 120).category, "Poor");
  assert.equal(cpcbAqi(20, 400).category, "Very poor");
  assert.equal(cpcbAqi(600, 900).value, 500);
});

test("24-hour mean only counts hours up to now and needs enough data", () => {
  const times = Array.from({ length: 48 }, (_, i) => `2026-11-24T${String(i % 24).padStart(2, "0")}:00`).map((t, i) => (i < 24 ? t.replace("24T", "23T") : t));
  const vals = times.map((_, i) => (i < 24 ? 10 : 30));
  assert.equal(last24Mean(times, vals, "2026-11-23T23:30"), 10);
  assert.equal(last24Mean(times, vals, "2026-11-24T11:00"), (12 * 10 + 12 * 30) / 24);
  assert.equal(last24Mean(times, vals.map(() => null), "2026-11-24T11:00"), undefined);
});

test("latest satellite scan comes from the layer's time dimension", () => {
  const caps = `<Layer><Name>msg_iodc:ir108</Name><Dimension name="time" default="current">2020-08-01T00:00:00.000Z/2026-11-24T02:00:00.000Z/PT15M</Dimension></Layer>`;
  assert.equal(latestScan(caps), "2026-11-24T02:00:00.000Z");
  assert.equal(latestScan("<Name>other</Name>"), undefined);
});

test("IBJA rates come from the page's embedded JSON", () => {
  const html = `<input type="hidden" name="HdnGold" id="HdnGold" value="{&quot;labels&quot;:[&quot;20/11/2026&quot;,&quot;23/11/2026&quot;],&quot;purity999&quot;:[123893,124945],&quot;purity916&quot;:[1,2]}" />`;
  const { gold, silver } = parseIbja(html);
  assert.deepEqual(gold, [
    { date: "2026-11-20", value: 123893 },
    { date: "2026-11-23", value: 124945 },
  ]);
  assert.deepEqual(silver, []);
});

test("a quote is the latest value and its change from the previous one", () => {
  const q = quoteFrom({ id: "x", name: "X", unit: "", decimals: 2, source: "S" }, [
    { date: "2026-11-23", value: 110 },
    { date: "2026-11-20", value: 100 },
    { date: "2026-11-19", value: -5 },
  ])!;
  assert.equal(q.value, 110);
  assert.equal(q.change, 10);
  assert.equal(q.changePct, 10);
  assert.equal(q.asOf, "2026-11-23");
  assert.equal(q.history.length, 2);
  assert.equal(quoteFrom({ id: "x", name: "X", unit: "", decimals: 2, source: "S" }, [{ date: "2026-11-23", value: 1 }]), undefined);
});

test("README excerpts drop front matter, badges, code and markup", () => {
  const md = "---\nlicense: mit\n---\n# Tool\n[![ci](https://x/b.svg)](https://x)\nA **fast** [tool](https://t) for things.\n```sh\nrm -rf /\n```\n<p>More</p>";
  assert.equal(readmeExcerpt(md), "Tool A **fast** tool for things. More");
});

test("weather codes map to words and icons", () => {
  assert.deepEqual(weatherWords(0), { label: "Clear", sky: "clear" });
  assert.equal(weatherWords(81).sky, "rain");
  assert.equal(weatherWords(95).label, "Thunderstorms");
  assert.equal(weatherWords(1234).label, "Mixed");
});

test("panel schema drops bad rows and unsafe links instead of failing", () => {
  const p = PanelsSchema.parse({
    tech: {
      fetchedAt: "2026-11-24T00:00:00Z",
      repos: [
        { name: "a/b", url: "javascript:alert(1)", stars: 1, createdAt: "x", what: "w" },
        { name: "c/d", url: "https://github.com/c/d", stars: 5, createdAt: "x", what: "w" },
      ],
      models: [],
      tools: [],
    },
    markets: { nope: true },
  });
  assert.equal(p.tech?.repos.length, 1);
  assert.equal(p.tech?.repos[0].name, "c/d");
  assert.equal(p.markets, undefined);
});

test("index sources: Screener's closes, a broker's sentence, CNBC's quote and FRED's CSV", async () => {
  const { parseScreener, parseBroker, parseCnbc, parseFred } = await import("../pipeline/panels/markets.ts");
  const s = JSON.stringify({ datasets: [{ metric: "Volume", values: [["2026-12-24", 0]] }, { metric: "Price", values: [["2026-12-24", "82179.20"], ["2026-12-28", "82519.08"], ["bad", "x"]] }] });
  assert.deepEqual(parseScreener(s), [{ date: "2026-12-24", value: 82179.2 }, { date: "2026-12-28", value: 82519.08 }]);
  assert.deepEqual(parseScreener("<html>Verifying...</html>"), []);
  const up = "<p>As on 28 Dec 2026, the <b>BSE SENSEX</b> is trading at ₹82,519.08, up by 0.41% from the previous close of ₹82,179.20. The index</p>";
  assert.deepEqual(parseBroker(up, "BSE SENSEX"), { date: "2026-12-28", value: 82519.08, prevClose: 82179.2 });
  assert.equal(parseBroker(up, "Nifty 50"), undefined);
  const c = `{"change":"-52.49","last":"7,430.93","last_time":"2026-12-24","previous_day_closing":"7,430.93"}`;
  assert.deepEqual(parseCnbc(c), { date: "2026-12-24", value: 7430.93, prevClose: 7430.93 + 52.49 });
  assert.deepEqual(parseFred("observation_date,SP500\n2026-12-23,7378.44\n2026-12-25,\n"), [{ date: "2026-12-23", value: 7378.44 }]);
});

test("an index falls through to its next source when one blocks us, goes stale or changes its page", async () => {
  const { readIndex } = await import("../pipeline/panels/markets.ts");
  const src = (source: string, pts: { date: string; value: number }[], prevClose?: number) => ({ source, url: source, read: () => ({ points: pts, prevClose }) });
  const get = async (url: string) => (url === "blocked" ? { ok: false, status: 403, text: "" } : { ok: true, status: 200, text: "x" });
  const today = "2026-12-29";
  const old = src("old", [{ date: "2026-12-14", value: 84602 }]);
  const good = src("good", [{ date: "2026-12-28", value: 82519 }], 82179);
  const stored = { sensex: { "2026-12-15": 84459 } };
  const q = await readIndex({ id: "sensex", name: "Sensex", sources: [src("blocked", [{ date: "2026-12-28", value: 1 }]), src("changed", []), old, good] }, stored, today, get);
  assert.equal(q?.source, "good");
  assert.equal(q?.asOf, "2026-12-28");
  assert.equal(q?.change, 340); // from the page's own previous close, not our 15 December value
  // Everything down: the stored closes still give a dated value.
  const down = await readIndex({ id: "sensex", name: "Sensex", sources: [src("blocked", [])] }, stored, today, get);
  assert.equal(down?.value, 82519);
  assert.equal(down?.asOf, "2026-12-28");
});

test("Wikipedia film tables carry month and day down the rows and skip red links", async () => {
  const { parseWikiFilms } = await import("../pipeline/panels/culture.ts");
  const html = `<table class="wikitable"><tr><th>Opening</th><th>Title</th></tr>
<tr><td rowspan="3"><b>N<br />O<br />V</b></td><td rowspan="2"><b>20</b></td><td><i><a href="/wiki/Pratap" title="Pratap">Pratap</a></i></td></tr>
<tr><td><i><a href="/w/index.php?title=Nobody&amp;action=edit&amp;redlink=1" class="new">Nobody</a></i></td></tr>
<tr><td><b>27</b></td><td><i><a href="/wiki/Gunmaaster_G9">Gunmaaster G9</a></i></td></tr></table>`;
  assert.deepEqual(parseWikiFilms(html, 2026, "Hindi"), [
    { title: "Pratap", date: "2026-11-20", url: "https://en.wikipedia.org/wiki/Pratap", language: "Hindi" },
    { title: "Gunmaaster G9", date: "2026-11-27", url: "https://en.wikipedia.org/wiki/Gunmaaster_G9", language: "Hindi" },
  ]);
});

test("films: only ones people are reading about, biggest first; upcoming in date order", async () => {
  const { rankFilms } = await import("../pipeline/panels/culture.ts");
  const f = (title: string, date: string) => ({ title, date, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`, language: "Hollywood" });
  const films = [f("Small Film", "2026-11-20"), f("Big Film", "2026-11-13"), f("Bigger Film", "2026-11-20"), f("Old Film", "2026-09-01"), f("Later Film", "2026-12-18"), f("Sooner Film", "2026-11-27"), f("Far Film", "2027-03-01"), f("Café Film", "2026-12-04")];
  const views = new Map([["Big_Film", 50_000], ["Bigger_Film", 200_000], ["Old_Film", 90_000], ["Later_Film", 120_000], ["Sooner_Film", 20_000], ["Far_Film", 300_000], ["Café_Film", 10_000]]);
  const { now, soon } = rankFilms(films, views, "2026-11-24");
  assert.deepEqual(now.map((m) => m.title), ["Bigger Film", "Big Film"]);
  assert.deepEqual(soon.map((m) => m.title), ["Sooner Film", "Café Film", "Later Film"]);
});

test("film posters come from the infobox and trailers from Wikidata's YouTube IDs", async () => {
  const { parseInfoboxPoster, parseWikidataTrailer } = await import("../pipeline/panels/culture.ts");
  const page = `<style>.infobox-image{}</style><table class="infobox vevent"><tr><td colspan="2" class="infobox-image"><span><a href="/wiki/File:X.jpg"><img src="//thumb.wikimedia.org/wikipedia/en/thumb/4/48/X_%28poster%29.jpg/250px-X_%28poster%29.jpg?utm_source=en.wikipedia.org" width="250"></a></span></td></tr></table>`;
  assert.equal(parseInfoboxPoster(page), "https://thumb.wikimedia.org/wikipedia/en/thumb/4/48/X_%28poster%29.jpg/250px-X_%28poster%29.jpg");
  assert.equal(parseInfoboxPoster("<p>no infobox</p>"), undefined);
  const st = (id: string, text: string) => `<div id="Q1$x" class="wikibase-statementview wb-normal"><a href="https://www.youtube.com/watch?v=${id}">${id}</a> ${text}</div>`;
  const item = `<div class="wikibase-statementgroupview" id="P1651" data-property-id="P1651">` +
    st("aZXBFirj6b4", "subject named as Now in Production language of work or name English") +
    st("3_9vCamtuPY", "object of statement has role teaser trailer language of work or name English number of viewers/listeners 9,000,000") +
    st("NdvqHc56lE0", "object of statement has role trailer language of work or name English number of viewers/listeners 14,393,259") +
    st("5jEeTPYVBsY", "object of statement has role trailer language of work or name English number of viewers/listeners 700,774") +
    `</div><div class="wikibase-statementgroupview" id="P2047"><a href="https://www.youtube.com/watch?v=zzzzzzzzzzz">x</a> trailer</div>`;
  assert.equal(parseWikidataTrailer(item, "English"), "NdvqHc56lE0");
  assert.equal(parseWikidataTrailer(`<div class="wikibase-statementgroupview" id="P1651">${st("aZXBFirj6b4", "Now in Production")}</div>`), undefined);
});

test("GitHub repos: fast risers only, with forks, fastest first", async () => {
  const { vetRepos } = await import("../pipeline/panels/tech.ts");
  const now = Date.parse("2026-11-24T00:00:00Z");
  const r = (name: string, stars: number, forks: number, daysOld: number, extra = {}) => ({
    full_name: name, html_url: `https://github.com/${name}`, description: "d", stargazers_count: stars, forks_count: forks, language: null,
    created_at: new Date(now - daysOld * 86400e3).toISOString(), fork: false, archived: false, ...extra,
  });
  const out = vetRepos([
    r("a/steady", 3000, 200, 20), // 150 a day
    r("b/rocket", 1200, 90, 2), // 600 a day
    r("c/slow", 900, 50, 25), // 36 a day: too slow
    r("d/small", 250, 30, 1), // under 300 stars
    r("e/farmed", 8000, 10, 4), // no forks to speak of
    r("f/fork", 5000, 400, 3, { fork: true }),
    r("b/rocket", 1200, 90, 2), // listed by both searches
  ], now);
  assert.deepEqual(out.map((x) => [x.full_name, x.perDay]), [["b/rocket", 600], ["a/steady", 150]]);
  // Today's gain, not the average since launch, sets the pace; an old project can rise, one we
  // listed lately is left out, and an early hit that has gone quiet drops.
  const now2 = vetRepos([r("old/riser", 40000, 3000, 2000), r("a/steady", 3000, 200, 20), r("b/rocket", 1200, 90, 2), r("was/hot", 45000, 3000, 14)], now, new Map([["old/riser", 1800], ["was/hot", 60]]), new Set(["b/rocket"]));
  assert.deepEqual(now2.map((x) => [x.full_name, x.perDay, x.today]), [["old/riser", 1800, 1800], ["a/steady", 150, undefined]]);
});

test("GitHub trending: names and today's stars are read from the page", async () => {
  const { parseTrending } = await import("../pipeline/panels/tech.ts");
  const row = (name: string, stars: string) => `<article class="Box-row"><h2 class="h3 lh-condensed"><a data-x="1" href="/${name}" class="Link"><span>o /</span> r</a></h2><p class="col-9">d</p><a href="/${name}/stargazers">9,999</a><span class="d-inline-block float-sm-right">${stars}</span></article>`;
  assert.deepEqual(parseTrending(`<div>${row("Thysrael/Horizon", "<svg></svg> 1,851 stars today")}${row("a/one", "1 star today")}${row("b/none", "")}</div>`), [{ name: "Thysrael/Horizon", today: 1851 }, { name: "a/one", today: 1 }]);
});

test("GitHub list: most useful first, two of a kind at most, dropped ones out", async () => {
  const { pickRepos } = await import("../pipeline/panels/tech.ts");
  const x = (name: string, perDay: number, area: string, use: number, keep = true) => ({ row: { name, perDay }, note: { what: "w", area, use, keep } });
  const out = pickRepos([x("a1", 900, "ai-agent", 2), x("a2", 800, "ai-agent", 3), x("a3", 700, "ai-agent", 3), x("h", 120, "hardware", 3), x("joke", 5000, "other", 1), x("bad", 9000, "app", 3, false)]);
  assert.deepEqual(out.map((r) => r.name), ["a2", "a3", "h", "joke"]);
});

test("GitHub list: projects in recent editions, this morning's included, count as shown", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { shownRepos } = await import("../pipeline/panels/tech.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shown-"));
  for (const [id, name] of [["2026-12-01-am", "Old/One"], ["2026-12-27-am", "A/Yesterday"], ["2026-12-28-am", "b/morning"], ["2026-12-28-pm", "c/self"]])
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ panels: { tech: { repos: [{ name }] } } }));
  assert.deepEqual([...shownRepos(dir, "2026-12-28-pm")].sort(), ["a/yesterday", "b/morning"]);
  fs.rmSync(dir, { recursive: true });
});

test("GIFT Nifty: price and previous close from a broker's page, in either wording", async () => {
  const { parseGiftNifty } = await import("../pipeline/panels/markets.ts");
  const kotak = `<div class="text-grey-35 my-[15px] xl:px-0">As on <!-- -->07 Dec 2026<!-- -->, the <!-- -->GIFT Nifty<!-- --> is trading at<!-- --> <!-- -->25994.5<!-- -->, <!-- -->up<!-- --> by <!-- -->0.00<!-- -->% from the previous close of <!-- -->25994<!-- -->. The index opened at <!-- -->25950<!-- -->.</div>`;
  assert.deepEqual(parseGiftNifty(kotak), { date: "2026-12-07", value: 25994.5, prevClose: 25994 });
  const fivePaisa = `<p>As on 08 Dec 2026 02:44 AM , Gift Nifty live price: <span>26,051.50</span> , down by <span>-0.03 %</span> from the previous close of 26,060.00. It opened</p>`;
  assert.deepEqual(parseGiftNifty(fivePaisa), { date: "2026-12-08", value: 26051.5, prevClose: 26060 });
  assert.equal(parseGiftNifty("<p>GIFT Nifty is closed</p>"), undefined);
});

test("markets history: fetched closes merge into the stored ones, so a gap or a bad day keeps the chart", async () => {
  const { mergeHistory } = await import("../pipeline/panels/markets.ts");
  const stored = { "2026-11-27": 100, "2026-12-01": 101, "2026-12-03": 103 };
  const merged = mergeHistory(stored, [{ date: "2026-12-02", value: 102 }, { date: "2026-12-03", value: 103.5 }], "2026-12-07");
  assert.deepEqual(merged, { "2026-11-27": 100, "2026-12-01": 101, "2026-12-02": 102, "2026-12-03": 103.5 });
  // Older than 60 days drops out.
  assert.deepEqual(mergeHistory({ "2026-09-01": 1 }, [], "2026-12-07"), {});
});

test("markets: a quote whose last value is more than five days old is left off the board", async () => {
  const { isStale } = await import("../pipeline/panels/markets.ts");
  assert.equal(isStale("2026-11-30", "2026-12-07"), true);
  assert.equal(isStale("2026-12-04", "2026-12-07"), false); // Friday's close on a Monday
  assert.equal(isStale("2026-12-02", "2026-12-07"), false); // five days: a long weekend
});
