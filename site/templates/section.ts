// A standing page for each section and city (/startups/, /bengaluru/): its latest stories across
// editions, at an address that doesn't change. Edition pages are new every day, so a search engine
// or a reader who wants "Bengaluru news" had no page to land on or come back to.

import type { Edition, Story } from "../types.ts";
import type { SiteCtx } from "./layout.ts";
import { SITE_ORIGIN, cardPath, page, slimMasthead } from "./layout.ts";
import { CITIES, FALLBACK_NAMES, editionPath, esc, isCity, longDate, slotName } from "./helpers.ts";
import { rowStory } from "./front.ts";

/** Sections with their own page, in the paper's order; markets has no stories. */
export const SECTION_PAGES = ["india", "world", "business", "startups", "ai-software", "science-tech", "health-environment", "entertainment", "sports", "weather", ...CITIES.map((c) => c.id)];
const MAX_STORIES = 40;
const MIN_STORIES = 3;

const TITLES: Record<string, [title: string, about: string]> = {
  india: ["India news today", "The day’s main news from India: government, courts, states, the economy and society"],
  world: ["World news today", "The day’s main world news, chosen for readers in India"],
  business: ["India business news today", "Companies, the economy, jobs and markets, from India and the world"],
  startups: ["India startup news: funding, acquisitions and programmes", "Funding rounds, acquisitions, new funds and programmes for founders in India"],
  "ai-software": ["AI, software and robotics news today", "AI models, software and robots: what was released, and what it does, in plain words"],
  "science-tech": ["Science and technology news today", "Research, space, gadgets and the internet, in plain words"],
  "health-environment": ["Health and environment news today", "Public health, medicine, climate and wildlife"],
  entertainment: ["Entertainment news today", "Films, streaming, music and fashion from India and abroad"],
  sports: ["Sports news today", "Cricket, football, tennis, chess and more: results first"],
  weather: ["India weather news", "Storms, rain, heat and cold in India and abroad"],
};

export interface SectionStories {
  id: string;
  name: string;
  path: string;
  /** Newest edition first. */
  days: { ed: Edition; stories: Story[] }[];
}

/** The latest stories of a section across editions; undefined when it has too few for a page. */
export function sectionPageStories(editions: Edition[], id: string): SectionStories | undefined {
  const days: SectionStories["days"] = [];
  const seen = new Set<string>();
  let n = 0;
  for (const ed of [...editions].reverse()) {
    if (n >= MAX_STORIES) break;
    const stories = ed.stories
      .filter((s) => s.section === id && !seen.has(s.id))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, MAX_STORIES - n);
    if (!stories.length) continue;
    stories.forEach((s) => seen.add(s.id));
    n += stories.length;
    days.push({ ed, stories });
  }
  return n >= MIN_STORIES ? { id, name: FALLBACK_NAMES[id] ?? id, path: `/${id}/`, days } : undefined;
}

export function renderSectionPage(sec: SectionStories, ctx: SiteCtx): string {
  const [title, about] = TITLES[sec.id] ?? (isCity(sec.id) ? [`${sec.name} news today`, `${sec.name}’s own news: civic issues, transport, water, housing, jobs, schools and hospitals`] : [`${sec.name} news`, sec.name]);
  const sentence = `${about}. Each story is written with AI from the outlets credited on it, with every source linked.`;
  const url = `${SITE_ORIGIN}${sec.path}`;
  const all = sec.days.flatMap((d) => d.stories.map((s) => ({ ed: d.ed, s })));
  const main = `<div class="wrap section-page">
<header class="page-head">
<h1 class="page-title">${esc(title)}</h1>
<p class="page-lede">${esc(sentence)} <a href="${sec.path}feed.xml">RSS feed</a></p>
</header>
<ol class="days">
${sec.days
  .map(
    (d) => `<li class="day">
<h2 class="day-title"><a href="${editionPath(d.ed.id)}"><time datetime="${esc(d.ed.date)}">${esc(longDate(d.ed.date))}</time>${d.ed.slot === "evening" ? `, ${slotName(d.ed.slot).toLowerCase()}` : ""}</a></h2>
<div class="rows rows--day">${d.stories.map((s) => rowStory(d.ed, s)).join("\n")}</div>
</li>`,
  )
  .join("\n")}
</ol>
</div>`;
  return page({
    title: `${title} · Measured Edition`,
    description: sentence,
    canonicalPath: sec.path,
    feed: { title: `Measured Edition: ${sec.name}`, path: `${sec.path}feed.xml` },
    share: {
      image: cardPath(ctx),
      imageAlt: `${title}, from Measured Edition`,
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        url,
        description: sentence,
        inLanguage: "en-IN",
        mainEntity: { "@type": "ItemList", itemListElement: all.slice(0, 20).map(({ ed, s }, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_ORIGIN}/e/${ed.id}/${s.id}/`, name: s.headline })) },
      },
    },
    bodyClass: "page-section",
    header: slimMasthead(ctx),
    main,
    ctx,
  });
}
