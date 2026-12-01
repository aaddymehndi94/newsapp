# Launch readiness (2026-12-01)

The owner's brief, 1 Dec 2026: Claude web search is too expensive, so make our own work better.
Learn from the published editions, make the site legal without lowering quality, improve page
content, graphs and infographics, and get it ready for Reddit, SEO and real readers. The owner
handed over the how ("keep working on things… let me know if you need anything").

Cost rule: no new per-edition spend above a few cents. Everything here is code, prompts or
deterministic checks.

## Accuracy
- [x] Correct the two errors live in 2026-12-01-am (Duterte "first former head of state at the
      ICC": Gbagbo was tried there from 2016; repo hike "last month": it was on 7 Oct). Keep a
      public correction note on the story and a /corrections/ page.
- [x] Copy checks: relative months and years ("last month", "earlier this year") → absolute dates.
      "First", "only" and "record" claims whose wording isn't in any source → a revision note.
- [x] Writer rules for both of these.
- [x] Re-run the first-source cap after the coverage search adds outlets, so the /standards/
      promise of "about one in seven" holds.
- [x] Under-reported piece: don't repeat a subject from our last 14 days.

## Legal
- [ ] Contact, corrections and takedown address (needs the owner's Email Routing address).
- [x] Privacy notice: no cookies, Cloudflare analytics, localStorage, YouTube.
- [x] A visible AI byline on every story ("Written by AI from N reports").
- [x] Pictures: skip agency photos (Reuters, AP, AFP, Getty, PTI, ANI) where the page credits
      them; honour `max-image-preview:none` and `noimageindex`; fall back to Commons, then a map.
- [x] Honest UA for a public site: link to a page explaining the reader.
- [ ] Indian IT Rules 2021 (digital news publishers): the grievance officer and the MIB filing are
      the owner's decision; research first.

## Pictures and infographics (no AI cost)
- [x] "By the numbers" chart: figures the writer pulls out, kept only if each one appears in the
      sources.
- [-] Locator maps: dropped. MIB advisory DM/40/2026-DM (2 Nov 2026) asks publishers to use only
      Survey of India maps; a wrong border is a legal risk we don't need.
- [x] Earlier coverage: links to our own stories on the same subject (a timeline).

## Reach
- [x] Open Graph, Twitter card and NewsArticle JSON-LD on every page.
- [x] Our own share card image for each story (no outlet photos in shares).
- [x] RSS feed.
- [x] About page: who makes it, how, why. A sources page listing every outlet with its tier and leaning.
- [x] IndexNow pings after each edition (first ping 1 Dec: HTTP 202).
- [ ] Search Console verification (needs the owner).
- [x] Reddit launch kit: where, rules, draft posts.

## Sources
- [x] Right-of-centre perspective outlets (Swarajya, The Pioneer, The Sunday Guardian) at
      perspective tier, if their feeds work.

## Shipped 1 Dec (after the launch review)
- Charts: the writer may give 3–8 figures; kept only if each value is printed in the sources.
  CSS-drawn (the CSP forbids inline styles: 1% step classes), table for screen readers.
- Earlier on this story: by the editor's saga id (now kept across editions; recent sagas listed
  for the editor), else two rare shared names incl. one in both headlines.
- Story-so-far box no longer repeats its heading (26 of 46 did).
- RSS at /feed.xml; IndexNow key at the root; one-line tagline on front pages.
- UA now links /sources/#reader, which explains the reader and how to block it.
- Swarajya added (perspective, right). Guardian Open Platform key dropped (free key not for
  public apps); the Guardian is read by RSS only.

## Owner decisions still open
- Contact address (Email Routing) for corrections, takedowns and grievances.
- Grievance Officer under IT Rules 2021 Part III (named, India-resident; 24 h acknowledgement,
  15-day decision) and the MIB Rule 18 filing.
- Honour AI-specific robots groups (e.g. `User-agent: Claude`) once public?
- Search Console verification.
