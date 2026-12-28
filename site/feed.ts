// Reader-facing feeds and search-engine pings, all built from the editions with no AI cost.
// - feed.xml: RSS 2.0 of the last two editions, for feed readers (and Reddit/Discord bots); each
//   section and city has its own at /<section>/feed.xml, and daily.xml has one item an edition.
// - news-sitemap.xml: the last two days' stories, in the form Google News reads.
// - IndexNow (Bing, Yandex, Seznam, Naver): the key file lives at the site root; after each
//   deploy, site/indexnow.ts sends the new edition's addresses so they are crawled within hours.

import type { Edition } from "./types.ts";
import { editionName, editionPath, esc, isCity, longDate, sectionName, storyPath } from "./templates/helpers.ts";
import { SECTION_PAGES } from "./templates/section.ts";
import { SITE_ORIGIN } from "./templates/layout.ts";

/** Public by design: IndexNow checks it against /<key>.txt on our own domain. */
export const INDEXNOW_KEY = "59286bc476dad3ef875184d79fe22f5a";

const outlets = (n: number) => `${n} ${n === 1 ? "outlet" : "outlets"}`;

/** The site's feed, or one section's: `section` gives its id, name and path, and looks back a week. */
export function rssFile(editions: Edition[], section?: { id: string; name: string; path: string }): string {
  const recent = editions.slice(section ? -7 : -2).reverse();
  const items = recent.flatMap((ed) =>
    ed.stories.filter((s) => !section || s.section === section.id).map((s) => {
      const url = `${SITE_ORIGIN}${storyPath(ed.id, s.id)}`;
      const n = new Set(s.sources.map((x) => x.outlet)).size;
      const desc = `${s.dek}${s.dek && !/[.?!]$/.test(s.dek) ? "." : ""} ${s.special ? "Measured Edition analysis." : `Written with AI from ${outlets(n)}’ reporting, sources linked.`}`.trim();
      return `<item><title>${esc(s.headline)}</title><link>${esc(url)}</link><guid isPermaLink="true">${esc(url)}</guid><pubDate>${new Date(ed.publishedAt).toUTCString()}</pubDate><category>${esc(sectionName(ed, s.section))}</category><description>${esc(desc)}</description></item>`;
    }),
  );
  const built = recent[0] ? new Date(recent[0].publishedAt).toUTCString() : new Date().toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Measured Edition${section ? `: ${esc(section.name)}` : ""}</title>
<link>${SITE_ORIGIN}${section?.path ?? "/"}</link>
<atom:link href="${SITE_ORIGIN}${section?.path ?? "/"}feed.xml" rel="self" type="application/rss+xml"/>
<description>The day’s news from India and the world, balanced across outlets. One edition a day at 5 am IST, written with AI from several outlets’ reporting, every source linked.</description>
<language>en-IN</language>
<lastBuildDate>${built}</lastBuildDate>
<ttl>180</ttl>
${items.join("\n")}
</channel>
</rss>
`;
}

/** The addresses worth a fresh crawl after a new edition: the front page and its stories. */
export function indexNowUrls(editions: Edition[]): string[] {
  const latest = editions.at(-1);
  if (!latest) return [];
  return [`${SITE_ORIGIN}/`, ...SECTION_PAGES.filter((id) => latest.stories.some((s) => s.section === id)).map((id) => `${SITE_ORIGIN}/${id}/`), `${SITE_ORIGIN}/archive/`, `${SITE_ORIGIN}/corrections/`, ...latest.stories.map((s) => `${SITE_ORIGIN}${storyPath(latest.id, s.id)}`)];
}

/** The top of an edition in a few lines, for a daily post or email: the leads, then a few others. */
export function digest(ed: Edition, others = 4): { headline: string; url: string }[] {
  const byRank = [...ed.stories].filter((s) => !isCity(s.section)).sort((a, b) => a.rank - b.rank);
  const lead = ed.lead.flatMap((id) => byRank.filter((s) => s.id === id));
  // One each from sections the leads don't cover, so a post shows the paper's range.
  const used = new Set<string>(lead.map((s) => s.section));
  const rest = ["startups", "business", "ai-software", "science-tech", "health-environment", "sports", "entertainment"].flatMap((id) => (used.has(id) ? [] : byRank.filter((s) => s.section === id).slice(0, 1)));
  return [...lead, ...rest.slice(0, others)].map((s) => ({ headline: s.headline, url: `${SITE_ORIGIN}${storyPath(ed.id, s.id)}` }));
}

/** One item an edition (/daily.xml), for feed readers and email services that send once a day. */
export function dailyFile(editions: Edition[]): string {
  const items = editions.slice(-14).reverse().map((ed) => {
    const url = `${SITE_ORIGIN}${editionPath(ed.id)}`;
    const list = `<ul>${digest(ed).map((d) => `<li><a href="${esc(d.url)}">${esc(d.headline)}</a></li>`).join("")}</ul><p><a href="${esc(url)}">Read the whole edition</a></p>`;
    return `<item><title>${esc(`${editionName(ed)}, ${longDate(ed.date)}`)}</title><link>${esc(url)}</link><guid isPermaLink="true">${esc(url)}</guid><pubDate>${new Date(ed.publishedAt).toUTCString()}</pubDate><description>${esc(list)}</description></item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Measured Edition, once a day</title>
<link>${SITE_ORIGIN}/</link>
<atom:link href="${SITE_ORIGIN}/daily.xml" rel="self" type="application/rss+xml"/>
<description>The top of each edition in one item a day.</description>
<language>en-IN</language>
${items.join("\n")}
</channel>
</rss>
`;
}

/** Google's news sitemap: stories published in the two days before the newest edition. */
export function newsSitemapFile(editions: Edition[]): string {
  const newest = Date.parse(editions.at(-1)?.publishedAt ?? "") || 0;
  const urls = editions
    .filter((ed) => newest - Date.parse(ed.publishedAt) < 48 * 3600e3)
    .flatMap((ed) =>
      ed.stories.map(
        (s) => `<url><loc>${esc(`${SITE_ORIGIN}${storyPath(ed.id, s.id)}`)}</loc><news:news><news:publication><news:name>Measured Edition</news:name><news:language>en</news:language></news:publication><news:publication_date>${new Date(ed.publishedAt).toISOString()}</news:publication_date><news:title>${esc(s.headline)}</news:title></news:news></url>`,
      ),
    );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${urls.slice(0, 1000).join("\n")}\n</urlset>\n`;
}
