// Reader-facing feeds and search-engine pings, all built from the editions with no AI cost.
// - feed.xml: RSS 2.0 of the last two editions, for feed readers (and Reddit/Discord bots).
// - IndexNow (Bing, Yandex, Seznam, Naver): the key file lives at the site root; after each
//   deploy, site/indexnow.ts sends the new edition's addresses so they are crawled within hours.

import type { Edition } from "./types.ts";
import { esc, sectionName, storyPath } from "./templates/helpers.ts";
import { SITE_ORIGIN } from "./templates/layout.ts";

/** Public by design: IndexNow checks it against /<key>.txt on our own domain. */
export const INDEXNOW_KEY = "59286bc476dad3ef875184d79fe22f5a";

const outlets = (n: number) => `${n} ${n === 1 ? "outlet" : "outlets"}`;

export function rssFile(editions: Edition[]): string {
  const recent = editions.slice(-2).reverse();
  const items = recent.flatMap((ed) =>
    ed.stories.map((s) => {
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
<title>Measured Edition</title>
<link>${SITE_ORIGIN}/</link>
<atom:link href="${SITE_ORIGIN}/feed.xml" rel="self" type="application/rss+xml"/>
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
  return [`${SITE_ORIGIN}/`, `${SITE_ORIGIN}/archive/`, `${SITE_ORIGIN}/corrections/`, ...latest.stories.map((s) => `${SITE_ORIGIN}${storyPath(latest.id, s.id)}`)];
}
