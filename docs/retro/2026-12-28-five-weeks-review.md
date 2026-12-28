# Five weeks of editions: what the paper was about, and what changed

28 December 2026. Covers the 35 editions from 24 November to 28 December (2,391 stories).
Topics below come from a keyword sort of the headlines, so read them as rough shares, not counts.

## Is it too political?

Yes, and mostly by our own doing.

| | Politics, government, courts | War, diplomacy | Deaths, disaster, crime | Everything else |
|---|---|---|---|---|
| All stories | 31% | 12% | 7% | 49% |
| Without city sections | 26% | 14% | 7% | 53% |
| Top 20 of each edition | 41% | 17% | 7% | 34% |
| The four leads | 26% | 34% | 15% | 25% |

About half of each edition was already about other things, but the first screens were not: three
leads in four were politics, war or deaths. Of 140 leads, 52% came from World and 36% from India;
business had 7%, health 2%, and AI, science and weather 1% each.

Some of that is the news (Iran and Hormuz, Ukraine, Bangladesh). The rest was built in:

- Stories were ranked by consequence, effect on India, newness and public interest. A science or
  company story can't win on those.
- The editor was told to prefer hard news.
- India and World could each take 11 stories, and did nearly every day.
- The leads were told to be India plus world, with war and national decisions first.
- Business was mostly government: tax, state banks, fuel, the rupee.
- No feed covered startups. About one real startup or deal story appeared every few days.

## What changed

- **Topics.** The editor now labels what each story is about. Outside the cities an edition takes at
  most 8 politics, 5 conflict, 3 crime and 3 disaster stories; no topic fills more than about half
  of India or World. An edition may end shorter than its target rather than fill up with politics.
- **Scoring.** A story now earns points for being useful or interesting as well as for
  accountability (the higher counts), and is scored against its own section's news.
- **Leads.** At most two of four on politics, conflict, crime or disaster, and no topic twice.
- **Ranges.** India 6–9 and World 6–8 (both were 7–11). Target 64 stories (was 68).
- **Startups & Deals.** A new section of 3–7 stories, with a list of the day's funding rounds,
  acquisitions and programmes. Robotics joins AI and software.
- **23 new feeds:** Inc42, Entrackr, TechCrunch startups, EU-Startups, Y Combinator, Opportunity
  Desk, BusinessLine, Mint companies, Analytics India Magazine, IEEE Spectrum robotics, Robohub,
  Wired, Rest of World, New Atlas, education desks and others.
- **Removed:** In brief, the under-reported story, music charts. Older editions no longer show the
  first and last; old under-reported stories stay in the archive in their own sections.

Kept: two court or rights stories an edition, and every credible press-freedom story.

## Sensex and Nifty

Each index had one source. Around 14 December Google Finance began answering with a bot check; the
stored closes aged out and the tiles disappeared (Sensex on 20 December, Nifty on 21 December)
with only a log line. It was the third break from the same cause: one scraped source.

Now Sensex and Nifty have three independent sources each (Screener, Upstox, 5paisa), the S&P 500
and Nasdaq two (CNBC, the St. Louis Fed), and the next is tried when one refuses, changes or goes
stale. If an index still goes missing, the GitHub run is marked failed after the edition is
published, so an email goes out.

The weather panel was also missing on 18, 24 and 28 December: its fetch had one try. It now has
three, and a missing panel fails the run in the same way.

## Cost

| Period | Per edition |
|---|---|
| 24–26 November | $1.08–1.23 |
| 27 November – 7 December | $1.51–1.75 |
| 8–28 December | $1.88–2.20 |

The December rise came with translation of foreign headlines (618 on 28 December, for 48 credits),
the front-page pass and more. Changes: corrections come back as small edits instead of a full
rewrite with every source sent again; about a third fewer headlines are translated; the
front-page call and the under-reported story are gone; four fewer stories. The deals list adds
about 2 cents. Expected: $1.50–1.65, an estimate to check against the first editions. Each edition
now records its cost by stage (`stats.costByStage`).

## The suggested libraries

- **Horizon** gathers and scores news much as this pipeline does. Its per-category quotas are the
  idea behind the topic caps. Nothing to install.
- **Agent-Reach** lets an agent on someone's own computer read sites through their logged-in
  browser. It doesn't fit an unattended run on GitHub.
- **Defuddle**, an article extractor, returned little usable text in our setup; not adopted.
- What did help: reading the article text some pages publish in their own structured data. The Wire
  went from nothing to full articles. It is skipped when a page marks the article as
  subscribers-only.

## Limits kept

Paywalls, bot checks and robots.txt are still respected. That rules out The Ken, Tech in Asia,
Crunchbase News, The Robot Report, MediaNama and Google Finance.

## Check on the first editions

- The topic mix (`topic` on each story) and whether the caps leave sections thin.
- Whether the new feeds and market sources answer GitHub's servers; they were tested from a laptop.
- `stats.costByStage` against the estimate.
