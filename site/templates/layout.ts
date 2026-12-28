// Document shell, mastheads and footer shared by every page.

import type { Edition, Story } from "../types.ts";
import { CITIES, editionName, editionPath, esc, istClock, longDate, shortDate } from "./helpers.ts";

export interface SiteCtx {
  /** All editions, oldest first. */
  editions: Edition[];
  latest: Edition;
  /** True when any edition is a fixture: every page then carries a "sample" banner. */
  sample: boolean;
  css: string;
  js: string;
  fontPreloads: string[];
  /** Editions whose stories have their own share card at /og/<edition>/<story>.png. */
  cards?: Set<string>;
  /** Our earlier stories on the same running story (site/templates/related.ts). */
  /** Sections and cities that have their own page (site/templates/section.ts). */
  sectionPages?: { id: string; name: string; path: string }[];
  related?: (ed: Edition, s: Story) => { ed: Edition; s: Story }[];
}

/** The share card for a story, or the site's card when the story has none. */
export function cardPath(ctx: SiteCtx, editionId?: string, storyId?: string): string | undefined {
  if (ctx.sample) return undefined;
  if (editionId && storyId && ctx.cards?.has(editionId)) return `/og/${editionId}/${storyId}.png`;
  return ctx.cards ? "/og/site.png" : undefined;
}

/** What a link preview and a search engine read about a page beyond its title and description. */
export interface ShareMeta {
  /** Site path of the share card (1200×630 PNG). */
  image?: string;
  imageAlt?: string;
  type?: "article" | "website";
  /** ISO times, articles only. */
  published?: string;
  modified?: string;
  section?: string;
  /** schema.org data for the page, written as JSON-LD. */
  jsonLd?: Record<string, unknown>;
  /** Where the page sits in the site, as a second JSON-LD block. */
  breadcrumb?: Record<string, unknown>;
}

/**
 * Runs in <head> before first paint: applies a saved theme (or ?theme=light|dark, not saved)
 * and the reader's city (so the city section opens on it without a flash),
 * and swaps any picture that fails to load for its placeholder. Must stay byte-identical
 * across pages: its hash is pinned in the Content-Security-Policy.
 */
export const HEAD_SCRIPT =
  `(function(){var d=document.documentElement;d.className+=" js";try{var q=new URLSearchParams(location.search).get("theme"),t=q==="light"||q==="dark"?q:localStorage.getItem("meridian:theme");if(t==="light"||t==="dark")d.setAttribute("data-theme",t);var c=localStorage.getItem("meridian:city");if(/^(${CITIES.map((c) => c.id).join("|")})$/.test(c))d.setAttribute("data-city",c)}catch(e){}` +
  `document.addEventListener("error",function(e){var i=e.target;if(i&&i.tagName==="IMG"){var p=i.closest(".pic");if(p){p.classList.add("is-broken");i.remove()}}},true)})();`;

/** Browser chrome colours; must match --bg in site.css (site.js keeps them in sync on toggle). */
export const THEME_COLORS = { light: "#ffffff", dark: "#111111" } as const;

/** The public address. Each page names its own URL here as canonical, so the www and
 * workers.dev copies of the site don't compete with it in search results. */
export const SITE_ORIGIN = "https://measurededition.com";

/**
 * Cloudflare Web Analytics counts real readers without cookies (bots that don't run pages are
 * left out). Cloudflare injects its beacon into pages it serves to browsers ("automatic setup"),
 * so our pages carry no tag of their own (two tags would count every visit twice); the
 * Content-Security-Policy only has to let the beacon load and report. Checked in headless Chrome
 * on 2026-11-25.
 */
export const ANALYTICS_SCRIPT = "https://static.cloudflareinsights.com";
export const ANALYTICS_REPORT = "https://cloudflareinsights.com";

export interface PageOpts {
  title: string;
  /** Site path of this page ("/e/<id>/<story>/"), given as its canonical URL. */
  canonicalPath?: string;
  /** Keep this page out of search (the 404 page). Fixture builds are always kept out. */
  noindex?: boolean;
  description?: string;
  share?: ShareMeta;
  /** A feed of this page's own, offered besides the site's. */
  feed?: { title: string; path: string };
  bodyClass: string;
  bodyAttrs?: Record<string, string>;
  header: string;
  main: string;
  ctx: SiteCtx;
}

export function page(o: PageOpts): string {
  const attrs = Object.entries(o.bodyAttrs ?? {})
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join("");
  const preloads = o.ctx.fontPreloads
    .map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`)
    .join("\n");
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
${o.description ? `<meta name="description" content="${esc(o.description)}">` : ""}
${o.ctx.sample ? `<meta name="robots" content="noindex, nofollow">` : o.noindex ? `<meta name="robots" content="noindex">` : ""}
${o.canonicalPath && !o.ctx.sample ? `<link rel="canonical" href="${SITE_ORIGIN}${esc(o.canonicalPath)}">` : ""}
${o.ctx.sample ? "" : shareTags(o)}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="${THEME_COLORS.light}" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="${THEME_COLORS.dark}" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
${o.ctx.sample ? "" : `<link rel="alternate" type="application/rss+xml" title="Measured Edition" href="/feed.xml">${o.feed ? `<link rel="alternate" type="application/rss+xml" title="${esc(o.feed.title)}" href="${esc(o.feed.path)}">` : ""}`}
<script>${HEAD_SCRIPT}</script>
${preloads}
<link rel="stylesheet" href="${o.ctx.css}">
<script src="${o.ctx.js}" defer></script>
</head>
<body class="${esc(o.bodyClass)}"${attrs}>
<a class="skip" href="#main">Skip to main content</a>
${o.ctx.sample ? `<p class="sample-banner">Sample edition: these stories are invented, for testing the site. They are not news.</p>` : ""}
${o.header}
<main id="main" tabindex="-1">
${o.main}
</main>
${footer(o.ctx)}
</body>
</html>
`;
}

/** JSON for a <script> data block: "<" escaped so no string inside can close the tag. */
export function jsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function shareTags(o: PageOpts): string {
  const sh = o.share ?? {};
  const title = o.title.replace(/ · Measured Edition$/, "");
  const tags = [
    `<meta property="og:site_name" content="Measured Edition">`,
    `<meta property="og:type" content="${sh.type ?? "website"}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    o.description ? `<meta property="og:description" content="${esc(o.description)}">` : "",
    o.canonicalPath ? `<meta property="og:url" content="${SITE_ORIGIN}${esc(o.canonicalPath)}">` : "",
    `<meta property="og:locale" content="en_IN">`,
  ];
  if (sh.image) {
    tags.push(
      `<meta property="og:image" content="${SITE_ORIGIN}${esc(sh.image)}">`,
      `<meta property="og:image:type" content="image/png">`,
      `<meta property="og:image:width" content="1200">`,
      `<meta property="og:image:height" content="630">`,
      `<meta property="og:image:alt" content="${esc(sh.imageAlt ?? title)}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    );
  }
  if (sh.published) tags.push(`<meta property="article:published_time" content="${esc(sh.published)}">`);
  if (sh.modified) tags.push(`<meta property="article:modified_time" content="${esc(sh.modified)}">`);
  if (sh.section) tags.push(`<meta property="article:section" content="${esc(sh.section)}">`);
  if (sh.breadcrumb) tags.push(`<script type="application/ld+json">${jsonForScript(sh.breadcrumb)}</script>`);
  if (sh.jsonLd) tags.push(`<script type="application/ld+json">${jsonForScript(sh.jsonLd)}</script>`);
  return tags.filter(Boolean).join("\n");
}

const ICON_THEME = `<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor"/></svg>`;
export const ICON_BACK = `<svg class="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function themeToggle(): string {
  return `<button class="icon-btn theme-toggle" type="button" data-theme-toggle aria-label="Switch theme" hidden>${ICON_THEME}<span class="visually-hidden theme-toggle-label">Theme</span></button>`;
}

/** Masthead for an edition front page: wordmark, theme button, and one edition line. */
export function frontMasthead(ed: Edition, ctx: SiteCtx): string {
  const sameDay = ctx.editions.filter((e) => e.date === ed.date && e.id !== ed.id);
  const other = sameDay[0];
  const otherLink = other
    ? `<a class="mast-link" href="${editionPath(other.id)}">${editionName(other)}</a>`
    : "";
  return `<header class="masthead">
<div class="wrap mast-row">
<h1 class="wordmark"><a href="/">Measured Edition</a></h1>
${themeToggle()}
</div>
<p class="wrap tagline">The day’s news, each story written with AI from several outlets across the spectrum, every source linked. <a href="/standards/">How it works</a></p>
<div class="wrap mast-sub">
<p class="edition-line"><strong>${editionName(ed)}</strong><span><time datetime="${esc(ed.publishedAt)}"><span class="date-long">${esc(longDate(ed.date))}</span><span class="date-short">${esc(shortDate(ed.date))}</span></time></span><span><span class="date-long">Updated </span>${istClock(ed.publishedAt)}</span></p>
<p class="mast-links">${otherLink}<a class="mast-link" href="/archive/">All editions</a></p>
</div>
</header>`;
}

/**
 * Compact top bar for articles, the archive and the 404 page: a way back on the left, the
 * wordmark in the middle, the theme button on the right. Sticky, so the way back is always
 * one tap away.
 */
export function slimMasthead(ctx: SiteCtx, back?: string): string {
  const left = back ?? `<a class="back" href="/">${ICON_BACK}<span>Latest</span></a>`;
  return `<header class="topbar">
<div class="wrap topbar-row">
<div class="topbar-left">${left}</div>
<a class="wordmark wordmark--slim" href="/">Measured Edition</a>
<div class="topbar-right">${themeToggle()}</div>
</div>
</header>`;
}

function footer(ctx: SiteCtx): string {
  return `<footer class="site-foot">
<div class="wrap foot-grid">
<p class="foot-mark">Measured Edition</p>
<div class="foot-note">
<p>Stories on Measured Edition are written and edited with Claude, an AI made by Anthropic, from the reporting of the outlets credited on each story, and balanced across outlets of different leanings. Pictures belong to their credited owners and link to where they were published.</p>
<p>No ads and no cookies. We count visits with Cloudflare Web Analytics, which doesn’t identify you. Which stories you have read is remembered only in this browser.</p>
</div>
<nav class="foot-nav" aria-label="Site">
<a href="/">Latest edition</a>
<a href="/archive/">All editions</a>
<a href="/about/">About</a>
<a href="/standards/">How we work</a>
<a href="/sources/">Our sources</a>
<a href="/corrections/">Corrections</a>
<a href="/privacy/">Privacy</a>
<a href="/feed.xml">RSS feed</a>
</nav>
${ctx.sectionPages?.length ? `<nav class="foot-nav foot-sections" aria-label="Sections and cities">${ctx.sectionPages.map((s) => `<a href="${esc(s.path)}">${esc(s.name)}</a>`).join("")}</nav>` : ""}
</div>
</footer>`;
}
