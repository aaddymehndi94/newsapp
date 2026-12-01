# Reddit launch kit (drafted 1 Dec 2026)

## Before the first post
- [ ] Contact address live on the site (Email Routing: editor@measurededition.com → owner's inbox).
- [ ] Search Console verified and the sitemap submitted (Bing can import it from there).
- [ ] Two or three clean editions in a row after the 1 Dec fixes (check /corrections/ stays short).
- [ ] Cloudflare Web Analytics on, so we can see what a post brings.

## Where, and the rules that matter
| Place | When | Notes |
|---|---|---|
| r/SideProject | Any day; best 7–9 pm IST (US morning) | Text post, link in the body. Say you built it. Reply to every comment for the first few hours. |
| r/developersIndia | Showcase Sunday thread only (next: Sun 13 Dec 2026) | Self-promotion outside that thread is removed. The technical angle works best. |
| r/bangalore | Only after messaging the mods | Ask first; lead with the Bengaluru city page, not the whole site. |
| r/india | Don't | Bans AI-generated content. |
| r/InternetIsBeautiful | Don't | Not open to this kind of site. |

General: one subreddit a day, never the same text twice, no vote asking, no alt accounts. Say plainly
that the stories are written by AI (Claude) from other outlets' reporting: people will ask, and
being upfront is the difference between "interesting" and "AI slop".

## Draft: r/SideProject
**Title:** I built a free daily news site that writes each story from several outlets across the spectrum, every source linked

**Body:**
I read six or seven news sites every day to get a balanced picture of what happened in India and
the world. So I built the edition I wanted: measurededition.com.

Every morning at 5 am IST it reads about 85 outlets' public feeds, picks the day's stories, and
writes each one from several outlets' reporting (left, centre and right), with every source linked
and its leaning shown. Outlets with the same owner count as one, and a story can't rest on a single
outlet whose owner has an interest in it.

The writing is done by AI (Claude), and code checks it before it goes out: a story with a number
no source gives, a "first" or "record" no source claims, or a date that doesn't match the calendar
goes back to be rewritten. Mistakes that get through are corrected in public.

No ads, no accounts, no tracking cookies, no personalisation: everyone sees the same edition.

I'd love to hear what's missing, what reads wrong, and whether the leaning marks are useful.

## Draft: r/developersIndia Showcase Sunday
**Measured Edition: a daily news edition built by a pipeline, about ₹135 a day to run**

- GitHub Actions starts at 3:37 am IST; a Cloudflare Worker serves the static site.
- About 180 feeds from 85 outlets (RSS and news sitemaps), grouped into events; an editor model picks the slate,
  a writer model writes each story through the Batch API (half price).
- Code, not the model, enforces the rules: owner caps, first-source tiers, repeat detection, figures
  and "firsts" checked against the sources, a revision pass for the worst 25 stories.
- Charts only when every figure is in the sources; share cards drawn with satori.
- About $1.60 an edition all in.

Happy to talk about the checks, the costs, or what broke.

## Answers to have ready
- **"Isn't this just AI slop?"** Every story links its sources, its numbers and claims are checked
  against them in code before publishing, and errors are corrected in public at /corrections/.
- **"How do you decide leaning?"** AllSides and Media Bias ratings where they exist, common perception
  for Indian outlets; owners and tiers matter more than left/right (see /sources/).
- **"Do you copy articles?"** No: each story is written fresh from several outlets and links each one;
  we read only free pages and never get round paywalls.
- **"Why should I trust it?"** You shouldn't on faith; the sources are one tap away on every story.
