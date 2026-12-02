// A story's figures as a small bar chart, drawn in HTML and CSS so it is crisp, responsive and
// follows the light and dark themes. One series, so one colour and no legend: the caption names
// the measure. Values sit at the bar tips (bars) or on the caps (columns); the axis is left out.
// A table with the same figures is there for screen readers.
//
// "time" charts draw columns, oldest to newest, the newest in full ink (it is usually the news);
// "compare" charts draw horizontal bars. Any negative value draws horizontal bars from a zero line.
//
// The site's Content-Security-Policy allows no inline style attributes, so sizes are classes in
// 1% steps (p-0…p-100 for length, o-0…o-100 for a bar's offset, n-3…n-8 for the column count),
// defined in site.css.

import type { StoryChart } from "../types.ts";
import { esc } from "./helpers.ts";

const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const pct = (x: number) => Math.max(0, Math.min(100, Math.round(x * 100)));

export function chartValue(c: StoryChart, v: number): string {
  const n = nf.format(v).replace(/^-/, "−");
  return c.unit.trim() === "%" ? `${n}%` : n;
}

function caption(c: StoryChart): string {
  const unit = c.unit.trim() && c.unit.trim() !== "%" ? ` (${esc(c.unit.trim())})` : c.unit.trim() === "%" ? " (%)" : "";
  // The note should be just who published the figures, but is sometimes a sentence of its own.
  const note = c.note.trim().replace(/[.;,\s]+$/, "");
  const source = !note ? "" : /^(figures|source|data|according)\b/i.test(note) ? note : `Source: ${note}`;
  return `<figcaption class="schart-cap"><span class="schart-title">${esc(c.title)}${unit}</span>${
    source ? `<span class="schart-note">${esc(source)}</span>` : ""
  }</figcaption>`;
}

function table(c: StoryChart): string {
  return `<table class="visually-hidden"><caption>${esc(c.title)}</caption><thead><tr><th scope="col">${c.kind === "time" ? "Period" : "Item"}</th><th scope="col">${esc(c.unit || "Value")}</th></tr></thead><tbody>${c.points
    .map((p) => `<tr><th scope="row">${esc(p.label)}</th><td>${esc(chartValue(c, p.value))}</td></tr>`)
    .join("")}</tbody></table>`;
}

function columns(c: StoryChart): string {
  const max = Math.max(...c.points.map((p) => p.value)) || 1;
  const last = c.points.length - 1;
  return `<div class="schart-cols n-${c.points.length}" aria-hidden="true">${c.points
    .map(
      (p, i) => `<div class="schart-col${i === last ? " is-key" : ""}" title="${esc(`${p.label}: ${chartValue(c, p.value)}`)}"><span class="schart-well"><span class="schart-val">${esc(chartValue(c, p.value))}</span><span class="schart-colbar p-${pct(p.value / max)}"></span></span><span class="schart-lab">${esc(p.label)}</span></div>`,
    )
    .join("")}</div>`;
}

function bars(c: StoryChart): string {
  const lo = Math.min(0, ...c.points.map((p) => p.value));
  const hi = Math.max(0, ...c.points.map((p) => p.value));
  const span = hi - lo || 1;
  const zero = ((0 - lo) / span) * 100;
  return `<div class="schart-bars${lo < 0 ? " has-neg" : ""}" aria-hidden="true">${c.points
    .map((p) => {
      const w = Math.abs(p.value) / span;
      const left = p.value < 0 ? zero / 100 - w : zero / 100;
      return `<div class="schart-row" title="${esc(`${p.label}: ${chartValue(c, p.value)}`)}"><span class="schart-lab">${esc(p.label)}</span><span class="schart-track"><span class="schart-bar p-${pct(w)} o-${pct(left)}${p.value < 0 ? " is-neg" : ""}"></span>${
        lo < 0 ? `<span class="schart-zero o-${pct(zero / 100)}"></span>` : ""
      }</span><span class="schart-val">${esc(chartValue(c, p.value))}</span></div>`;
    })
    .join("")}</div>`;
}

export function renderChart(c: StoryChart | undefined): string {
  if (!c || c.points.length < 3) return "";
  const negative = c.points.some((p) => p.value < 0);
  return `<figure class="schart">${caption(c)}${c.kind === "time" && !negative ? columns(c) : bars(c)}${table(c)}</figure>`;
}
