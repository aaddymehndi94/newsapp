// Measured Edition static site builder.
//
//   node site/build.ts [--data data/editions] [--out dist]
//
// Reads every *.json edition in the data directory, then wipes and rewrites the output
// directory: front pages, articles, archive, 404, robots.txt, sitemap.xml, _headers and hashed assets.

import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEdition } from "./schema.ts";
import { renderArticle } from "./templates/article.ts";
import { relatedIndex } from "./templates/related.ts";
import { INDEXNOW_KEY, dailyFile, newsSitemapFile, rssFile } from "./feed.ts";
import { renderArchive, renderNotFound } from "./templates/archive.ts";
import { renderFront } from "./templates/front.ts";
import { SECTION_PAGES, renderSectionPage, sectionPageStories } from "./templates/section.ts";
import { renderStandards } from "./templates/standards.ts";
import { renderAbout, renderCorrections, renderPrivacy, renderSources } from "./templates/pages.ts";
import type { SiteCtx } from "./templates/layout.ts";
import { dayMonthYear, editionPath, esc, sectionName, storyPath } from "./templates/helpers.ts";
import { siteCard, storyCard } from "./og.ts";
import { ANALYTICS_REPORT, ANALYTICS_SCRIPT, HEAD_SCRIPT, SITE_ORIGIN } from "./templates/layout.ts";
import type { Edition } from "./types.ts";

const SITE_DIR = path.dirname(fileURLToPath(import.meta.url));
const ASSET_SRC = path.join(SITE_DIR, "assets");

export interface BuildOptions {
  dataDir: string;
  outDir: string;
  /** Silence warnings (tests). */
  quiet?: boolean;
  /** Draw share cards (default true; never for fixture builds). */
  cards?: boolean;
}

/** Editions whose stories get their own share card: links are shared in the first days. */
const CARD_EDITIONS = 3;

/** Share cards for the newest editions' stories, plus the site's own card. */
async function writeCards(outDir: string, editions: Edition[]): Promise<Set<string>> {
  const done = new Set<string>();
  await mkdir(path.join(outDir, "og"), { recursive: true });
  await writeFile(path.join(outDir, "og", "site.png"), await siteCard());
  for (const ed of editions.slice(-CARD_EDITIONS)) {
    await mkdir(path.join(outDir, "og", ed.id), { recursive: true });
    for (const s of ed.stories) {
      await writeFile(path.join(outDir, "og", ed.id, `${s.id}.png`), await storyCard(s, sectionName(ed, s.section), dayMonthYear(ed.date)));
    }
    done.add(ed.id);
  }
  return done;
}

export interface BuildResult {
  editions: string[];
  pages: number;
  warnings: string[];
}

export async function loadEditions(dataDir: string, warn: (m: string) => void): Promise<Edition[]> {
  let names: string[];
  try {
    names = (await readdir(dataDir)).filter((n) => n.endsWith(".json")).sort();
  } catch (err) {
    throw new Error(`Cannot read data directory ${dataDir}: ${(err as Error).message}`);
  }
  const byId = new Map<string, Edition>();
  for (const name of names) {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(path.join(dataDir, name), "utf8"));
    } catch (err) {
      warn(`${name}: not valid JSON — ${(err as Error).message}`);
      continue;
    }
    const { edition, warnings } = parseEdition(raw, name);
    warnings.forEach(warn);
    if (!edition) continue;
    const prev = byId.get(edition.id);
    if (prev && Date.parse(prev.publishedAt) > Date.parse(edition.publishedAt)) continue;
    byId.set(edition.id, edition);
  }
  // Order by edition (date, then morning before evening), not by when a run happened to finish,
  // so re-running a morning edition never displaces that evening's edition from the front page.
  const order = (e: { date: string; slot: string }) => `${e.date}-${e.slot === "morning" ? "a" : "b"}`;
  return [...byId.values()].sort((a, b) => order(a).localeCompare(order(b)) || Date.parse(a.publishedAt) - Date.parse(b.publishedAt));
}

/** Refuse to wipe anything that is obviously not a build directory. */
function assertSafeOutDir(outDir: string, dataDir: string): void {
  const out = path.resolve(outDir);
  const data = path.resolve(dataDir);
  const within = (child: string, parent: string) => {
    const rel = path.relative(parent, child);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  };
  const forbidden = [path.parse(out).root, os.homedir(), process.cwd(), SITE_DIR, path.dirname(SITE_DIR)];
  if (forbidden.some((f) => out === path.resolve(f))) throw new Error(`Refusing to wipe ${out}`);
  if (within(process.cwd(), out) || within(data, out) || within(out, data)) {
    throw new Error(`Refusing to use ${out} as the output directory (it overlaps the data or working directory)`);
  }
  if (within(out, SITE_DIR)) throw new Error(`Refusing to build into the site source directory (${out})`);
}

const sha = (buf: Buffer | string, n = 10) => createHash("sha256").update(buf).digest("hex").slice(0, n);

async function writeAssets(outDir: string): Promise<{ css: string; js: string; fontPreloads: string[] }> {
  const out = path.join(outDir, "assets");
  await mkdir(path.join(out, "fonts"), { recursive: true });
  const css = await readFile(path.join(ASSET_SRC, "site.css"));
  const js = await readFile(path.join(ASSET_SRC, "site.js"));
  const cssName = `site.${sha(css)}.css`;
  const jsName = `site.${sha(js)}.js`;
  await writeFile(path.join(out, cssName), css);
  await writeFile(path.join(out, jsName), js);
  await copyFile(path.join(ASSET_SRC, "favicon.svg"), path.join(out, "favicon.svg"));
  for (const f of await readdir(path.join(ASSET_SRC, "fonts"))) {
    await copyFile(path.join(ASSET_SRC, "fonts", f), path.join(out, "fonts", f));
  }
  return {
    css: `/assets/${cssName}`,
    js: `/assets/${jsName}`,
    fontPreloads: ["/assets/fonts/source-serif-4-latin.woff2", "/assets/fonts/schibsted-grotesk-latin.woff2"],
  };
}

function headersFile(sample: boolean): string {
  const scriptHash = createHash("sha256").update(HEAD_SCRIPT).digest("base64");
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'sha256-${scriptHash}'${sample ? "" : ` ${ANALYTICS_SCRIPT}`}`,
    "style-src 'self'",
    "img-src 'self' https: data:",
    "font-src 'self'",
    "frame-src https://www.youtube-nocookie.com",
    `connect-src 'self'${sample ? "" : ` ${ANALYTICS_REPORT}`}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
  const html = "  Cache-Control: public, max-age=120, must-revalidate";
  return `# Cloudflare static-assets headers. Generated by site/build.ts — do not edit by hand.
/*
${sample ? "  X-Robots-Tag: noindex, nofollow\n" : ""}  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()
  Cross-Origin-Opener-Policy: same-origin
  Content-Security-Policy: ${csp}

/
${html}

/index.html
${html}

/e/*
${html}

/archive/*
${html}
${SECTION_PAGES.map((id) => `
/${id}/*
${html}
`).join("")}
/404.html
${html}

/og/*
  Cache-Control: public, max-age=86400

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
}

/** Site-wide information pages, listed in the sitemap. */
const INFO_PATHS = ["/about/", "/standards/", "/sources/", "/corrections/", "/privacy/"];

/** Every public page, for search engines, dated by its edition's publication time. */
function sitemapFile(editions: Edition[], latest: Edition, sections: { path: string; ed: Edition }[]): string {
  const url = (p: string, ed: Edition) =>
    `  <url><loc>${esc(SITE_ORIGIN + p)}</loc><lastmod>${new Date(ed.publishedAt).toISOString()}</lastmod></url>`;
  const urls = [url("/", latest), url("/archive/", latest), ...sections.map((s) => url(s.path, s.ed)), ...INFO_PATHS.map((p) => url(p, latest))];
  for (const ed of editions) {
    if (ed.id !== latest.id) urls.push(url(editionPath(ed.id), ed));
    for (const s of ed.stories) urls.push(url(storyPath(ed.id, s.id), ed));
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

async function writePage(outDir: string, rel: string, html: string): Promise<void> {
  const file = path.join(outDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
}

export async function buildSite(opts: BuildOptions): Promise<BuildResult> {
  const warnings: string[] = [];
  const warn = (m: string) => {
    warnings.push(m);
    if (!opts.quiet) console.warn(`warning: ${m}`);
  };
  const editions = await loadEditions(opts.dataDir, warn);
  if (editions.length === 0) throw new Error(`No usable editions found in ${opts.dataDir}`);

  assertSafeOutDir(opts.outDir, opts.dataDir);
  await rm(opts.outDir, { recursive: true, force: true });
  await mkdir(opts.outDir, { recursive: true });

  const assets = await writeAssets(opts.outDir);
  const latest = editions[editions.length - 1];
  const sample = editions.some((e) => e.fixture === true);
  const sectionPages = SECTION_PAGES.flatMap((id) => sectionPageStories(editions, id) ?? []);
  const ctx: SiteCtx = { editions, latest, sample, ...assets, sectionPages, related: relatedIndex(editions) };
  if (!sample && opts.cards !== false) ctx.cards = await writeCards(opts.outDir, editions);

  let pages = 0;
  const put = async (rel: string, html: string) => {
    await writePage(opts.outDir, rel, html);
    pages++;
  };

  for (const ed of editions) {
    await put(path.join("e", ed.id, "index.html"), renderFront(ed, ctx));
    for (const story of ed.stories) {
      await put(path.join("e", ed.id, story.id, "index.html"), renderArticle(ed, story, ctx));
    }
  }
  await put("index.html", renderFront(latest, ctx, { root: true }));
  await put(path.join("archive", "index.html"), renderArchive(ctx));
  for (const sec of sectionPages) {
    await put(path.join(sec.id, "index.html"), renderSectionPage(sec, ctx));
    if (!sample) await writeFile(path.join(opts.outDir, sec.id, "feed.xml"), rssFile(editions, sec));
  }
  await put(path.join("standards", "index.html"), renderStandards(ctx));
  await put(path.join("corrections", "index.html"), renderCorrections(ctx));
  await put(path.join("about", "index.html"), renderAbout(ctx));
  await put(path.join("privacy", "index.html"), renderPrivacy(ctx));
  await put(path.join("sources", "index.html"), renderSources(ctx));
  await put("404.html", renderNotFound(ctx));
  // Fixture builds (invented stories) stay out of search; real editions are open to it.
  const robots = sample ? "User-agent: *\nDisallow: /\n" : `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\nSitemap: ${SITE_ORIGIN}/news-sitemap.xml\n`;
  await writeFile(path.join(opts.outDir, "robots.txt"), robots);
  if (!sample) {
    await writeFile(path.join(opts.outDir, "sitemap.xml"), sitemapFile(editions, latest, sectionPages.map((s) => ({ path: s.path, ed: s.days[0].ed }))));
    await writeFile(path.join(opts.outDir, "news-sitemap.xml"), newsSitemapFile(editions));
    await writeFile(path.join(opts.outDir, "daily.xml"), dailyFile(editions));
    await writeFile(path.join(opts.outDir, "feed.xml"), rssFile(editions));
    await writeFile(path.join(opts.outDir, `${INDEXNOW_KEY}.txt`), INDEXNOW_KEY);
  }
  await writeFile(path.join(opts.outDir, "_headers"), headersFile(sample));

  return { editions: editions.map((e) => e.id), pages, warnings };
}

// ---------- CLI ----------

function parseArgs(argv: string[]): { dataDir: string; outDir: string } {
  const out = { dataDir: "data/editions", outDir: "dist" };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inlineVal] = argv[i].split("=", 2);
    const val = () => inlineVal ?? argv[++i];
    if (flag === "--data") out.dataDir = val();
    else if (flag === "--out") out.outDir = val();
    else if (flag === "--help" || flag === "-h") {
      console.log("Usage: node site/build.ts [--data data/editions] [--out dist]");
      process.exit(0);
    } else throw new Error(`Unknown argument: ${argv[i]}`);
    if (!out.dataDir || !out.outDir) throw new Error(`Missing value for ${flag}`);
  }
  return out;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const started = performance.now();
    const res = await buildSite(args);
    const ms = Math.round(performance.now() - started);
    console.log(`Built ${res.pages} pages from ${res.editions.length} edition(s) into ${args.outDir} in ${ms} ms.`);
    console.log(`Latest: ${res.editions[res.editions.length - 1]}`);
  } catch (err) {
    console.error(`build failed: ${(err as Error).message}`);
    process.exit(1);
  }
}
