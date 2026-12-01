// Plain information pages (how we work, corrections, about, privacy, contact) share one shape:
// a title, a lede and short titled parts of prose.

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
