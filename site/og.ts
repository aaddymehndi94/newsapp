// Share cards: the picture a link preview shows (Reddit, WhatsApp, X, Slack…). Our own
// typographic card for each story, never an outlet's photo: a preview is a copy of the picture on
// someone else's site, and the outlets' photos are theirs (or their agencies') to license.
//
// 1200×630 PNG. Wordmark and section, the headline, then who reported it and the leaning mix of
// those outlets. Drawn with satori (layout and text) and resvg (raster), from static instances of
// the site's own fonts in site/og-fonts (OFL; made from the variable woff2 files with fontTools).

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import type { Leaning, Story } from "./types.ts";

const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "og-fonts");
export const CARD_W = 1200;
export const CARD_H = 630;

const INK = "#121212";
const INK_2 = "#3d3d3d";
const INK_3 = "#656565";
const RULE = "#e3e3e3";
const ACCENT = "#c4122f";
const LEANINGS: Leaning[] = ["left", "centre-left", "centre", "centre-right", "right"];

type Font = { name: string; data: Buffer; weight: 500 | 700; style: "normal" };
let fonts: Promise<Font[]> | undefined;
function loadFonts(): Promise<Font[]> {
  fonts ??= (async () => {
    const f = async (file: string, name: string, weight: 500 | 700): Promise<Font> => ({ name, data: await readFile(path.join(FONT_DIR, file)), weight, style: "normal" });
    return Promise.all([
      f("serif-700-latin.ttf", "Source Serif 4", 700),
      f("serif-700-ext.ttf", "Source Serif 4", 700),
      f("sans-700-latin.ttf", "Schibsted Grotesk", 700),
      f("sans-700-ext.ttf", "Schibsted Grotesk", 700),
      f("sans-500-latin.ttf", "Schibsted Grotesk", 500),
      f("sans-500-ext.ttf", "Schibsted Grotesk", 500),
    ]);
  })();
  return fonts;
}

// satori takes React-like element objects; these helpers keep the tree readable without JSX.
type El = { type: string; props: Record<string, unknown> };
const el = (type: string, style: Record<string, unknown>, ...children: (El | string)[]): El => ({ type, props: { style, children: children.length === 1 ? children[0] : children } });

function headlineSize(text: string): number {
  const n = text.length;
  return n <= 50 ? 68 : n <= 70 ? 60 : n <= 90 ? 54 : 48;
}

/** Five bars, left to right, as tall as the share of the story's outlets with that leaning. */
function leaningBars(story: Story): El | null {
  const counts = LEANINGS.map((l) => story.sources.filter((s) => s.leaning === l).length);
  const total = counts.reduce((a, b) => a + b, 0);
  if (total < 2) return null;
  const max = Math.max(...counts);
  const bars = counts.map((c) =>
    el("div", { display: "flex", width: 22, height: 6 + Math.round((c / max) * 40), background: c ? INK : RULE, borderRadius: 3 }),
  );
  return el(
    "div",
    { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 },
    el("div", { display: "flex", alignItems: "flex-end", gap: 6, height: 46 }, ...bars),
    el("div", { display: "flex", width: 134, justifyContent: "space-between", fontFamily: "Schibsted Grotesk", fontWeight: 500, fontSize: 17, color: INK_3 }, el("div", { display: "flex" }, "Left"), el("div", { display: "flex" }, "Right")),
  );
}

function outletsLine(story: Story): string {
  if (story.special) return `Measured Edition analysis · based on ${story.special.basedOn.join(", ")}`;
  const names = [...new Set(story.sources.map((s) => s.outlet.trim()))];
  if (!names.length) return "";
  const shown = names.slice(0, 3).join(", ");
  return `From ${names.length} ${names.length === 1 ? "outlet" : "outlets"}: ${shown}${names.length > 3 ? ` +${names.length - 3}` : ""}`;
}

function frame(top: El, middle: El, bottom: El): El {
  return el(
    "div",
    // satori sizes boxes content-box: the padding goes outside width and height.
    { display: "flex", flexDirection: "column", width: CARD_W - 128, height: CARD_H - 104, background: "#ffffff", padding: "54px 64px 50px", fontFamily: "Schibsted Grotesk" },
    top,
    middle,
    bottom,
  );
}

function topRow(right: string): El {
  return el(
    "div",
    { display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 22, borderBottom: `3px solid ${INK}` },
    el("div", { display: "flex", fontFamily: "Source Serif 4", fontWeight: 700, fontSize: 40, color: INK, letterSpacing: -0.8 }, "Measured Edition"),
    el("div", { display: "flex", fontFamily: "Schibsted Grotesk", fontWeight: 700, fontSize: 22, color: ACCENT, letterSpacing: 2.2, textTransform: "uppercase" }, right),
  );
}

async function render(tree: El): Promise<Buffer> {
  const svg = await satori(tree as never, { width: CARD_W, height: CARD_H, fonts: await loadFonts() });
  return new Resvg(svg, { fitTo: { mode: "width", value: CARD_W }, font: { loadSystemFonts: false } }).render().asPng();
}

export async function storyCard(story: Story, sectionName: string, dateText: string): Promise<Buffer> {
  const bars = leaningBars(story);
  const middle = el(
    "div",
    { display: "flex", flexGrow: 1, alignItems: "center", paddingTop: 10 },
    el("div", { display: "flex", fontFamily: "Source Serif 4", fontWeight: 700, fontSize: headlineSize(story.headline), lineHeight: 1.12, color: INK, letterSpacing: -0.6, maxHeight: 4 * 1.12 * headlineSize(story.headline), overflow: "hidden" }, story.headline),
  );
  const bottom = el(
    "div",
    { display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 32, paddingTop: 20, borderTop: `1px solid ${RULE}` },
    el(
      "div",
      { display: "flex", flexDirection: "column", gap: 8, flexShrink: 1 },
      el("div", { display: "flex", fontWeight: 500, fontSize: 24, color: INK_2 }, outletsLine(story)),
      el("div", { display: "flex", fontWeight: 500, fontSize: 20, color: INK_3 }, `${dateText} · written with AI, sources linked`),
    ),
    ...(bars ? [bars] : []),
  );
  return render(frame(topRow(sectionName), middle, bottom));
}

/** The card for the front page, the archive and the information pages. */
export async function siteCard(): Promise<Buffer> {
  const middle = el(
    "div",
    { display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center", gap: 22 },
    el("div", { display: "flex", fontFamily: "Source Serif 4", fontWeight: 700, fontSize: 66, lineHeight: 1.1, color: INK, letterSpacing: -0.8 }, "The day’s news from India and the world, balanced across outlets."),
    el("div", { display: "flex", fontWeight: 500, fontSize: 28, color: INK_2 }, "Every story is written from several outlets’ reporting, with every source linked and its leaning shown."),
  );
  const bottom = el(
    "div",
    { display: "flex", justifyContent: "space-between", paddingTop: 20, borderTop: `1px solid ${RULE}`, fontWeight: 500, fontSize: 22, color: INK_3 },
    "measurededition.com",
    "Free · no ads · no tracking cookies",
  );
  return render(frame(topRow("Daily at 5 am IST"), middle, bottom));
}
