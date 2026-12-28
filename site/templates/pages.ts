// Plain information pages (how we work, corrections, about, privacy, contact) share one shape:
// a title, a lede and short titled parts of prose.

import { OUTLETS, type OutletInfo, type Tier } from "../../config/sources.ts";
import { LANGUAGE_NAMES } from "../../config/languages.ts";
import type { Edition, Story } from "../types.ts";
import type { SiteCtx } from "./layout.ts";
import { page, slimMasthead } from "./layout.ts";
import { dayMonthYear, esc, storyPath } from "./helpers.ts";

export interface InfoPart {
  heading: string;
  /** Trusted HTML paragraphs (written in this repo, never from the pipeline). */
  paras: string[];
}

export function infoPage(ctx: SiteCtx, o: { path: string; title: string; lede: string; description: string; parts: InfoPart[]; bodyClass: string; extra?: string }): string {
  const main = `<div class="wrap standards">
<h1 class="page-title">${esc(o.title)}</h1>
<p class="page-lede">${o.lede}</p>
${o.parts.map((p) => `<section class="std-part"><h2 class="sub-title">${p.heading}</h2>${p.paras.map((x) => `<p>${x}</p>`).join("")}</section>`).join("\n")}
${o.extra ?? ""}
</div>`;
  return page({
    title: `${o.title} · Measured Edition`,
    description: o.description,
    canonicalPath: o.path,
    bodyClass: o.bodyClass,
    header: slimMasthead(ctx),
    main,
    ctx,
  });
}

/** Every correction on every story, newest first. */
export function allCorrections(editions: Edition[]): { ed: Edition; s: Story; date: string; text: string }[] {
  const out: { ed: Edition; s: Story; date: string; text: string }[] = [];
  for (const ed of editions) for (const s of ed.stories) for (const c of s.corrections ?? []) out.push({ ed, s, date: c.date, text: c.text });
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.ed.id.localeCompare(a.ed.id));
}

export function renderCorrections(ctx: SiteCtx): string {
  const list = allCorrections(ctx.editions);
  const items = list.length
    ? `<ol class="corr-list">${list
        .map(
          (c) => `<li class="corr"><p class="corr-date">${esc(dayMonthYear(c.date))}</p><p class="corr-story"><a href="${storyPath(c.ed.id, c.s.id)}">${esc(c.s.headline)}</a></p><p class="corr-text">${esc(c.text)}</p></li>`,
        )
        .join("")}</ol>`
    : `<p class="corr-none">No corrections yet.</p>`;
  return infoPage(ctx, {
    path: "/corrections/",
    title: "Corrections",
    lede: "When we get something wrong, we fix the story, say so on it, and list the fix here.",
    description: "Every error Measured Edition has corrected after publication, with what was wrong and what is right.",
    bodyClass: "page-standards page-corrections",
    parts: [],
    extra: items,
  });
}

// ───────────── about, privacy, sources ─────────────


/** Where readers write to us. Empty until the owner's address on the domain works. */
export const CONTACT_EMAIL = "";

const contactLine = () =>
  CONTACT_EMAIL
    ? `Write to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.`
    : "";

export function renderAbout(ctx: SiteCtx): string {
  const outlets = Object.keys(OUTLETS).length;
  return infoPage(ctx, {
    path: "/about/",
    title: "About Measured Edition",
    lede: "One calm edition of the day’s news each morning, written from many outlets’ reporting so you don’t have to read six sites to get the whole picture.",
    description: "What Measured Edition is, how an AI writes it from many outlets’ reporting, and what it is not.",
    bodyClass: "page-standards page-about",
    parts: [
      {
        heading: "What it is",
        paras: [
          "A free daily news edition from India, out at 5 am IST: the day’s main news from India and the world, business, science, sport and entertainment, startups and deals, and two to four stories for each of seven Indian cities. About sixty stories, each short enough to read on a phone.",
          "No ads, no paywall, no sign-up, no tracking cookies, and no feed tuned to what you clicked yesterday. Everyone gets the same edition.",
        ],
      },
      {
        heading: "How it is made",
        paras: [
          `Every morning a program reads about 240 news feeds from ${outlets} outlets in India and abroad and groups the reports of each event. An AI editor (Claude Opus, made by Anthropic) chooses the stories; an AI writer (Claude Sonnet) writes each one in its own words from three to six outlets’ reporting. Code then checks every story for copied wording, talk about the sources, stale dates and “first” or “record” claims no source makes, and sends it back for a rewrite when something is wrong.`,
          "Every story lists the reports it was written from, with a link to each and a mark for the outlet’s general leaning, so you can see the mix and read the originals. <a href=\"/standards/\">How we work</a> sets out the rules, and <a href=\"/sources/\">our sources</a> lists every outlet with its owner and tier.",
        ],
      },
      {
        heading: "What it is not",
        paras: [
          "We have no reporters. Everything here rests on the work of the journalists whose outlets are credited on each story; if a story matters to you, read their reports and support them.",
          "An AI can get things wrong. When we find an error we fix the story, say so on it, and list it on the <a href=\"/corrections/\">corrections page</a>.",
        ],
      },
      ...(CONTACT_EMAIL
        ? [{ heading: "Contact", paras: [`Corrections, complaints, takedown requests and anything else: ${contactLine()} We reply within a day or two.`] }]
        : []),
    ],
  });
}

export function renderPrivacy(ctx: SiteCtx): string {
  return infoPage(ctx, {
    path: "/privacy/",
    title: "Privacy",
    lede: "We don’t collect personal information. Here is everything this site and the services it uses can see.",
    description: "Measured Edition has no accounts, forms, ads or tracking cookies. What the site, Cloudflare and YouTube can see when you read it.",
    bodyClass: "page-standards page-privacy",
    parts: [
      {
        heading: "What we collect",
        paras: [
          "Nothing that identifies you. There are no accounts, no forms, no ads and no tracking cookies. We count visits with Cloudflare Web Analytics, which records which pages are viewed without cookies and without identifying visitors.",
        ],
      },
      {
        heading: "What your browser keeps",
        paras: [
          "Your choice of light or dark theme, the city you picked, and which stories you have opened (so they show as read) are kept in your own browser’s storage. They are never sent to us. Clearing your browser’s site data removes them.",
        ],
      },
      {
        heading: "Pictures, videos and sharing",
        paras: [
          "Story pictures load from the outlets that published them, so those outlets’ servers see a request from your browser, as they would if you visited them; we tell your browser not to send them which page you were reading. A video loads from YouTube only when you press play, from YouTube’s no-cookie address; after that, Google’s privacy policy applies.",
          "The “Send on WhatsApp” and “Share” buttons on a story are plain links: nothing is loaded from WhatsApp or anyone else, and nothing is sent, until you tap one.",
        ],
      },
      {
        heading: "Hosting",
        paras: [
          "The site is served by Cloudflare, which handles each request (including your IP address) to deliver pages and block attacks, under its own privacy policy. We keep no server logs of our own.",
          ...(CONTACT_EMAIL ? [`Questions about privacy: ${contactLine()}`] : []),
        ],
      },
    ],
  });
}

const TIER_TEXT: Record<Tier, [string, string]> = {
  primary: ["First-hand sources", "Public bodies’ and companies’ own statements, releases and data. Can lead a story about themselves."],
  wire: ["News agencies", "Wire services whose reports other outlets carry. Can lead a story."],
  core: ["Outlets with their own reporting", "Can lead a story."],
  corroborate: ["Second sources only", "Outlets whose owners’ business interests, paid-content deals or record call for a second source: they can confirm a story but never be its first or only source."],
  perspective: ["Views and specialist outlets", "Used for how a story is seen, or on their beat; not as a story’s first source."],
};
const TIER_ORDER: Tier[] = ["wire", "primary", "core", "perspective", "corroborate"];
const LEAN_TEXT: Record<string, string> = { left: "Left", "centre-left": "Centre-left", centre: "Centre", "centre-right": "Centre-right", right: "Right" };

export function renderSources(ctx: SiteCtx): string {
  const groups = TIER_ORDER.map((tier) => {
    const rows = (Object.entries(OUTLETS) as [string, OutletInfo][])
      .filter(([, o]) => o.tier === tier)
      .sort(([a], [b]) => a.localeCompare(b));
    if (!rows.length) return "";
    const [title, note] = TIER_TEXT[tier];
    return `<section class="std-part src-group"><h2 class="sub-title">${esc(title)}</h2><p>${esc(note)}</p>
<table class="src-table"><thead><tr><th scope="col">Outlet</th><th scope="col">Owner</th><th scope="col">Leaning</th></tr></thead><tbody>${rows
      .map(([name, o]) => `<tr><td>${esc(name)}${o.lang && LANGUAGE_NAMES[o.lang] ? ` <span class="src-lang">(${esc(LANGUAGE_NAMES[o.lang])})</span>` : ""}</td><td>${esc(o.owner)}</td><td>${o.leaning ? LEAN_TEXT[o.leaning] ?? "" : ""}</td></tr>`)
      .join("")}</tbody></table></section>`;
  }).join("\n");
  return infoPage(ctx, {
    path: "/sources/",
    title: "Our sources",
    lede: `Every outlet Measured Edition reads, with its owner, what it may be used for, and its general leaning. Outlets with the same owner count as one.`,
    description: "Every outlet Measured Edition writes from, with its owner, its tier and its general leaning.",
    bodyClass: "page-standards page-sources",
    parts: [
      {
        heading: `<span id="reader">How we read outlets’ sites</span>`,
        paras: [
          "Our reader identifies itself as MeasuredEditionReader, with a link to this page. Once a day, at about 3:30 am India time, it reads outlets’ public RSS feeds and news sitemaps, then the free pages they list. It never gets round a paywall or a login, never pretends to be a browser or a person, and stops at a site that refuses it.",
          "From 3 December 2026 it follows the robots.txt rules a site sets for all crawlers or for MeasuredEditionReader. A site that doesn’t want to be read can add <code>User-agent: MeasuredEditionReader</code> followed by <code>Disallow: /</code>.",
          "It uses what a story needs: the headline, the link and the passages to write from and check against. Pages aren’t stored once the edition is made, and every story credits and links the outlets it draws on.",
        ],
      },
      {
        heading: "Outlets in other languages",
        paras: [
          "Some of the best reporting on India’s states and districts is in Hindi, Marathi, Bengali, Tamil, Telugu, Kannada, Malayalam and the country’s other languages, and a German or French paper is often the best source on its own country. We read these outlets in the original. Their headlines are translated into English with AI so our editor can weigh them beside everyone else’s, and our writer works from the original text. On a story’s page, a source in another language is marked with its language, its headline is our translation, and the link opens the original.",
        ],
      },
      {
        heading: "About the leaning marks",
        paras: [
          "Leanings are rough guides to an outlet’s editorial stance (from AllSides and Media Bias ratings where they exist, and common perception for Indian outlets), not a judgement of accuracy. In India, closeness to the government and owners’ interests often matter more than left and right, which is why owners and tiers count for more in how we choose sources.",
        ],
      },
    ],
    extra: groups,
  });
}
