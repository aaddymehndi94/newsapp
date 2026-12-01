# Launch readiness (2026-12-01)

The owner's brief, 1 Dec 2026: Claude web search is too expensive, so make our own work better.
Learn from the published editions, make the site legal without lowering quality, improve page
content, graphs and infographics, and get it ready for Reddit, SEO and real readers. The owner
handed over the how ("keep working on things… let me know if you need anything").

Cost rule: no new per-edition spend above a few cents. Everything here is code, prompts or
deterministic checks.

## Accuracy
- [ ] Correct the two errors live in 2026-12-01-am (Duterte "first former head of state at the
      ICC": Gbagbo was tried there from 2016; repo hike "last month": it was on 7 Oct). Keep a
      public correction note on the story and a /corrections/ page.
- [ ] Copy checks: relative months and years ("last month", "earlier this year") → absolute dates.
      "First", "only" and "record" claims whose wording isn't in any source → a revision note.
- [ ] Writer rules for both of these.
- [ ] Re-run the first-source cap after the coverage search adds outlets, so the /standards/
      promise of "about one in seven" holds.
- [ ] Under-reported piece: don't repeat a subject from our last 14 days.

## Legal
- [ ] Contact, corrections and takedown address (needs the owner's Email Routing address).
- [ ] Privacy notice: no cookies, Cloudflare analytics, localStorage, YouTube.
- [ ] A visible AI byline on every story ("Written by AI from N reports").
- [ ] Pictures: skip agency photos (Reuters, AP, AFP, Getty, PTI, ANI) where the page credits
      them; honour `max-image-preview:none` and `noimageindex`; fall back to Commons, then a map.
- [ ] Honest UA for a public site: link to a page explaining the reader.
- [ ] Indian IT Rules 2021 (digital news publishers): the grievance officer and the MIB filing are
      the owner's decision; research first.

## Pictures and infographics (no AI cost)
- [ ] "By the numbers" chart: figures the writer pulls out, kept only if each one appears in the
      sources.
- [ ] Locator maps with Natural Earth's India point-of-view boundaries, from the dateline.
- [ ] Earlier coverage: links to our own stories on the same subject (a timeline).

## Reach
- [ ] Open Graph, Twitter card and NewsArticle JSON-LD on every page.
- [ ] Our own share card image for each story (no outlet photos in shares).
- [ ] RSS feed.
- [ ] About page: who makes it, how, why. A sources page listing every outlet with its tier and leaning.
- [ ] IndexNow pings; Search Console verification (needs the owner).
- [ ] Reddit launch kit: where, rules, draft posts.

## Sources
- [ ] Right-of-centre perspective outlets (Swarajya, The Pioneer, The Sunday Guardian) at
      perspective tier, if their feeds work.
