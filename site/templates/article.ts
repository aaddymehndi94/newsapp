// Article page: picture, headline, key facts, body, context, framing, video, sources,
// then more to read so the reader never has to go back to keep going.

import { LANGUAGE_NAMES } from "../../config/languages.ts";
import type { Edition, Story } from "../types.ts";
import { renderChart } from "./chart.ts";
import { rowStory } from "./front.ts";
import type { SiteCtx } from "./layout.ts";
import { ICON_BACK, SITE_ORIGIN, cardPath, page, slimMasthead } from "./layout.ts";
import {
  byId,
  editionName,
  editionPath,
  storyPath,
  esc,
  has,
  inline,
  istClock,
  leaningMark,
  dayMonth,
  dayMonthYear,
  outletCount,
  paragraphs,
  pic,
  placeName,
  safeHttpUrl,
  sectionName,
  usableImageUrl,
  sectionStories,
  shortDate,
} from "./helpers.ts";

const EXTERNAL = 'target="_blank" rel="noopener noreferrer nofollow"';


/** Paths of the front pages this story was listed on; the back link uses history.back() from them. */
function frontPaths(ed: Edition, ctx: SiteCtx): string {
  const paths = [editionPath(ed.id), `${editionPath(ed.id)}index.html`];
  if (ctx.latest.id === ed.id) paths.push("/", "/index.html");
  return paths.join(" ");
}

function backLink(ed: Edition, s: Story, ctx: SiteCtx, cls: string, label: string): string {
  return `<a class="${cls}" href="${editionPath(ed.id)}#${esc(s.id)}" data-back data-front="${esc(frontPaths(ed, ctx))}">${ICON_BACK}<span>${label}</span></a>`;
}

/** "2026-11-30" in India for an ISO time. */
function isoDateIst(iso: string): string {
  return new Date(Date.parse(iso) + 5.5 * 3600e3).toISOString().slice(0, 10);
}

function hero(ed: Edition, s: Story): string {
  const img = s.image;
  const href = img ? safeHttpUrl(img.sourceUrl) : null;
  const credit = img && has(img.credit) ? esc(img.credit) : "";
  // Where and when the picture was published: an outlet's photo may be a file picture.
  const when = img?.kind === "outlet" && img.published && !Number.isNaN(Date.parse(img.published)) ? `, from its report of ${dayMonth(isoDateIst(img.published))}` : "";
  const caption = img && usableImageUrl(s) && credit
    ? `<figcaption class="credit">Photo: ${href ? `<a href="${esc(href)}" ${EXTERNAL}>${credit}</a>` : credit}${esc(when)}</figcaption>`
    : "";
  return `<figure class="hero">${pic(s, ed, "hero", { eager: true })}${caption}</figure>`;
}

function keyFacts(s: Story): string {
  const facts = s.keyFacts.filter(has);
  if (!facts.length) return "";
  return `<aside class="keyfacts" aria-labelledby="kf-h">
<h2 class="box-title" id="kf-h">Key facts</h2>
<ul>${facts.map((f) => `<li>${inline(f)}</li>`).join("")}</ul>
</aside>`;
}

function video(s: Story): string {
  const v = s.video;
  if (!v || !/^[A-Za-z0-9_-]{6,20}$/.test(v.youtubeId)) return "";
  const id = v.youtubeId;
  const title = has(v.title) ? v.title : "Video";
  return `<figure class="video">
<a class="video-lite" href="https://www.youtube.com/watch?v=${id}" data-yt="${id}" data-title="${esc(title)}" ${EXTERNAL}>
<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" width="480" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer">
<span class="video-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" focusable="false"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg></span>
<span class="visually-hidden">Play video: ${esc(title)}</span>
</a>
<figcaption class="video-cap"><span class="video-title">${esc(title)}</span><span class="video-src">${has(v.channel) ? `<span>${esc(v.channel)}</span><span class="sep" aria-hidden="true"></span>` : ""}<span>Plays from YouTube</span></span></figcaption>
</figure>`;
}

/** On a running story: who's who and what came before, ahead of today's news. */
function storySoFar(s: Story): string {
  if (!s.storySoFar || !has(s.background)) return "";
  // The writer sometimes opens with the heading itself ("The story so far: …").
  const text = s.background.replace(/^\s*(?:the\s+)?story\s+so\s+far\s*[:.—–-]\s*/i, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  return `<section class="sofar" aria-labelledby="sofar-h"><h2 class="box-title" id="sofar-h">The story so far</h2>${paragraphs(text)}</section>`;
}

function context(s: Story): string {
  const parts: string[] = [];
  if (has(s.whatNext)) parts.push(`<section class="ctx" aria-labelledby="next-h"><h2 class="sub-title" id="next-h">What’s next</h2>${paragraphs(s.whatNext)}</section>`);
  if (has(s.background) && !s.storySoFar) parts.push(`<section class="ctx" aria-labelledby="bg-h"><h2 class="sub-title" id="bg-h">Background</h2>${paragraphs(s.background)}</section>`);
  if (has(s.whyItMatters)) parts.push(`<section class="ctx" aria-labelledby="wim-h"><h2 class="sub-title" id="wim-h">Why it matters</h2>${paragraphs(s.whyItMatters)}</section>`);
  return parts.join("\n");
}

/** Our earlier stories on this running story, newest first: a reader can step back through it. */
function earlier(ed: Edition, s: Story, ctx: SiteCtx): string {
  const list = ctx.related?.(ed, s) ?? [];
  if (!list.length) return "";
  return `<section class="kr-block"><h2 class="kr-title">Earlier on this story</h2><ol class="thread">${list
    .map((r) => `<li><time datetime="${esc(r.ed.date)}">${esc(dayMonth(r.ed.date))}</time><a href="${esc(storyPath(r.ed.id, r.s.id))}">${esc(r.s.headline)}</a></li>`)
    .join("")}</ol></section>`;
}

/** The body, with the story's chart after its second paragraph (where the figures usually start). */
function bodyWithChart(s: Story): string {
  const paras = s.body.filter(has).map((p) => `<p>${inline(p)}</p>`);
  const chart = renderChart(s.chart);
  if (chart) paras.splice(Math.min(2, paras.length), 0, chart);
  return paras.join("\n");
}

/** Who wrote it, said plainly under the headline: an AI, from the reporting listed at the foot. */
function byline(s: Story): string {
  const n = outletCount(s);
  const from = s.special ? `from ${esc(s.special.basedOn.join(", "))}’s reporting` : n > 1 ? `from ${n} outlets’ reporting` : n === 1 ? "from one outlet’s reporting" : "";
  return `<p class="byline">Written with AI${from ? ` ${from}` : ""}${s.sources.length ? `, <a href="#src-h">sources below</a>` : ""}. <a href="/standards/">How we work</a></p>`;
}

/** Fixes made after publication, as newspapers print them: what was wrong and what is right. */
function corrections(s: Story): string {
  const cs = (s.corrections ?? []).filter((c) => has(c.text));
  if (!cs.length) return "";
  return `<aside class="analysis-note correction-note" aria-label="Corrections">${cs
    .map((c) => `<p><strong>Correction, ${esc(dayMonthYear(c.date))}.</strong> ${esc(c.text)}</p>`)
    .join("")}<p><a href="/corrections/">All corrections</a></p></aside>`;
}

function disclosure(s: Story): string {
  return has(s.disclosure) ? `<p class="disclosure">${esc(s.disclosure)} <a href="/standards/">How we work</a></p>` : "";
}

/** The under-reported piece: whose reporting it rests on and what we could not check. */
function analysisNote(s: Story): string {
  if (!s.special) return "";
  const src = s.sources[0];
  const href = src ? safeHttpUrl(src.url) : null;
  const outlets = s.special.basedOn.map(esc).join(", ");
  return `<aside class="analysis-note" aria-label="About this story">
<p><strong>${esc(s.special.label)}.</strong> A story the big outlets haven’t run, built on reporting by ${href ? `<a href="${esc(href)}" ${EXTERNAL}>${outlets}</a>` : outlets} and checked against it.</p>
${has(s.notChecked) ? `<p>${esc(s.notChecked)}</p>` : ""}
</aside>`;
}

function framing(s: Story): string {
  const ps = (s.perspectives ?? []).filter((p) => has(p.label) && has(p.summary));
  if (!ps.length) return "";
  return `<section class="framing" aria-labelledby="fr-h">
<h2 class="box-title" id="fr-h">How it’s being framed</h2>
<p class="framing-note">Outlets are presenting this story in different ways. Each view is summarised as reported, without endorsement.</p>
<dl>${ps
    .map(
      (p) => `<div class="persp"><dt>${esc(p.label)}</dt><dd><p>${inline(p.summary)}</p>${
        p.outlets.filter(has).length ? `<p class="persp-outlets">${p.outlets.filter(has).map(esc).join(", ")}</p>` : ""
      }</dd></div>`,
    )
    .join("")}</dl>
</section>`;
}

function sources(s: Story): string {
  if (!s.sources.length) return "";
  const items = s.sources
    .map((src) => {
      const href = safeHttpUrl(src.url);
      const title = has(src.title) ? esc(src.title) : "Original report";
      // An outlet in another language: its headline is our translation, and the link opens the original.
      const lang = src.lang ? LANGUAGE_NAMES[src.lang] : undefined;
      return `<li class="source"><div class="source-main"><span class="source-outlet">${esc(src.outlet)}${lang ? ` <span class="source-lang">in ${esc(lang)}</span>` : ""}</span>${
        href ? `<a class="source-title" href="${esc(href)}" ${EXTERNAL}>${title}</a>` : `<span class="source-title">${title}</span>`
      }</div>${leaningMark(src.leaning)}</li>`;
    })
    .join("");
  return `<section class="sources" aria-labelledby="src-h">
<h2 class="sub-title" id="src-h">Sources</h2>
<p class="sources-note">Reported from these outlets. The scale shows each outlet’s general leaning, from left to right.${s.sources.some((x) => x.lang) ? " Headlines from outlets in other languages are our English translations; the links open the originals." : ""}</p>
<ul>${items}</ul>
</section>`;
}

/** Up to 3 more from the same section (the ones after this one first), plus 2 top stories. */
export function keepReading(ed: Edition, s: Story): { next: Story[]; more: Story[] } {
  const inSection = sectionStories(ed, s.section).filter((x) => x.id !== s.id);
  const after = inSection.filter((x) => x.rank > s.rank);
  const before = inSection.filter((x) => x.rank < s.rank);
  const next = [...after, ...before].slice(0, 3);
  const taken = new Set([s.id, ...next.map((x) => x.id)]);
  const map = byId(ed);
  const leadFirst = [
    ...ed.lead.map((id) => map.get(id)).filter((x): x is Story => Boolean(x)),
    ...[...ed.stories].sort((a, b) => a.rank - b.rank),
  ];
  const more: Story[] = [];
  for (const x of leadFirst) {
    if (more.length >= 2) break;
    if (!taken.has(x.id)) {
      more.push(x);
      taken.add(x.id);
    }
  }
  return { next, more };
}

/**
 * Passing a story on. A plain WhatsApp link, which works without scripts and tells nobody anything
 * until it is tapped, and a button for the phone's own share menu, shown by site.js where there is one.
 */
function shareRow(ed: Edition, s: Story, ctx: SiteCtx): string {
  if (ctx.sample) return "";
  const url = `${SITE_ORIGIN}${storyPath(ed.id, s.id)}`;
  return `<p class="share-row"><a class="btn" href="https://wa.me/?text=${encodeURIComponent(`${s.headline}\n${url}`)}" ${EXTERNAL}>Send on WhatsApp</a><button class="btn" type="button" data-share="${esc(url)}" data-share-title="${esc(s.headline)}" hidden>Share</button></p>`;
}

export function renderArticle(ed: Edition, s: Story, ctx: SiteCtx): string {
  const sec = sectionName(ed, s.section);
  const sectionPage = ctx.sectionPages?.find((x) => x.id === s.section);
  const { next, more } = keepReading(ed, s);
  const metaParts = [
    sectionPage ? `<a class="meta-section" href="${esc(sectionPage.path)}">${esc(sec)}</a>` : `<span class="meta-section">${esc(sec)}</span>`,
    s.special ? `<span class="meta-special">${esc(s.special.label)}</span>` : "",
    s.developing ? `<span class="developing"><i class="dot" aria-hidden="true"></i>Developing</span>` : "",
    has(s.dateline) && placeName(s.dateline).toLowerCase() !== sec.toLowerCase() ? `<span class="place">${esc(placeName(s.dateline))}</span>` : "",
    `<time datetime="${esc(ed.publishedAt)}">${esc(shortDate(ed.date))}, ${istClock(ed.publishedAt)}</time>`,
    `<span>${Math.max(1, Math.round(s.readingMinutes))} min read</span>`,
  ].filter(Boolean);

  const main = `<div class="wrap article-wrap">
<article class="story" aria-labelledby="story-h">
${hero(ed, s)}
<header class="story-head">
<h1 class="hl hl--story" id="story-h">${esc(s.headline)}</h1>
${has(s.dek) ? `<p class="dek">${esc(s.dek)}</p>` : ""}
<p class="meta story-meta">${metaParts.join("")}</p>
${byline(s)}
</header>
<div class="story-grid">
${analysisNote(s)}
${keyFacts(s)}
${storySoFar(s)}
<div class="story-body">
${bodyWithChart(s)}
</div>
${corrections(s)}
${disclosure(s)}
${video(s)}
${context(s)}
${framing(s)}
${sources(s)}
${shareRow(ed, s, ctx)}
</div>
</article>
<aside class="keep-reading" aria-label="Keep reading">
${earlier(ed, s, ctx)}
${next.length ? `<section class="kr-block"><h2 class="kr-title">More in ${esc(sec)}</h2><div class="rows">${next.map((x) => rowStory(ed, x)).join("\n")}</div></section>` : ""}
${more.length ? `<section class="kr-block"><h2 class="kr-title">Also in this edition</h2><div class="rows">${more.map((x) => rowStory(ed, x, { withSection: true })).join("\n")}</div></section>` : ""}
</aside>
<p class="back-foot">${backLink(ed, s, ctx, "back back--foot", `Back to the ${editionName(ed).toLowerCase()}`)}</p>
</div>`;

  const url = `${SITE_ORIGIN}${storyPath(ed.id, s.id)}`;
  const card = cardPath(ctx, ed.id, s.id);
  const fixed = (s.corrections ?? []).map((c) => c.date).sort().pop();
  const modified = fixed ? new Date(`${fixed}T12:00:00+05:30`).toISOString() : undefined;
  return page({
    title: `${s.headline} · Measured Edition`,
    description: has(s.dek) ? s.dek : s.summary,
    canonicalPath: storyPath(ed.id, s.id),
    share: {
      type: "article",
      image: card,
      imageAlt: `${s.headline} (Measured Edition)`,
      published: ed.publishedAt,
      modified,
      section: sec,
      ...(sectionPage
        ? {
            breadcrumb: {
              "@context": "https://schema.org",
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Measured Edition", item: `${SITE_ORIGIN}/` },
                { "@type": "ListItem", position: 2, name: sec, item: `${SITE_ORIGIN}${sectionPage.path}` },
                { "@type": "ListItem", position: 3, name: s.headline },
              ],
            },
          }
        : {}),
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "NewsArticle",
        headline: s.headline.slice(0, 110),
        description: has(s.dek) ? s.dek : s.summary,
        url,
        mainEntityOfPage: url,
        datePublished: ed.publishedAt,
        ...(modified ? { dateModified: modified } : {}),
        ...(card ? { image: [`${SITE_ORIGIN}${card}`] } : {}),
        articleSection: sec,
        inLanguage: "en-IN",
        author: { "@type": "Organization", name: "Measured Edition", url: `${SITE_ORIGIN}/standards/` },
        publisher: { "@type": "Organization", name: "Measured Edition", url: SITE_ORIGIN },
        isBasedOn: s.sources.map((x) => safeHttpUrl(x.url)).filter(Boolean),
        ...(s.tags.length ? { keywords: s.tags.join(", ") } : {}),
      },
    },
    bodyClass: "page-article",
    bodyAttrs: { "data-edition": ed.id, "data-story": `${ed.id}/${s.id}` },
    header: slimMasthead(ctx, backLink(ed, s, ctx, "back", "Back")),
    main,
    ctx,
  });
}
