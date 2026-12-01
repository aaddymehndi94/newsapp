// A story's figures as a small bar chart, drawn in HTML and CSS so it is crisp, responsive and
// follows the light and dark themes. One series, so one colour and no legend: the caption names
// the measure. Values sit at the bar tips (bars) or on the caps (columns); the axis is left out.
// A table with the same figures is there for screen readers.
//
// "time" charts draw columns, oldest to newest, the newest in full ink (it is usually the news);
// "compare" charts draw horizontal bars. Any negative value draws horizontal bars from a zero line.

import type { StoryChart } from "../types.ts";
import { esc } from "./helpers.ts";

const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });

export function chartValue(c: StoryChart, v: number): string {
  return c.unit.trim() === "%" ? `${nf.format(v)}%` : nf.format(v);
}

function caption(c: StoryChart): string {
  const unit = c.unit.trim() && c.unit.trim() !== "%" ? ` (${esc(c.unit.trim())})` : c.unit.trim() === "%" ? " (%)" : "";
  return `<figcaption class="chart-cap"><span class="chart-title">${esc(c.title)}${unit}</span>${
    c.note.trim() ? `<span class="chart-note">Figures: ${esc(c.note.trim())}, as reported</span>` : ""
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
  return `<div class="chart-cols" aria-hidden="true" style="--n:${c.points.length}">${c.points
    .map(
      (p, i) => `<div class="chart-col${i === last ? " is-key" : ""}" title="${esc(`${p.label}: ${chartValue(c, p.value)}`)}"><span class="chart-well"><span class="chart-val">${esc(chartValue(c, p.value))}</span><span class="chart-colbar" style="--h:${(p.value / max).toFixed(3)}"></span></span><span class="chart-lab">${esc(p.label)}</span></div>`,
    )
    .join("")}</div>`;
}

function bars(c: StoryChart): string {
  const lo = Math.min(0, ...c.points.map((p) => p.value));
  const hi = Math.max(0, ...c.points.map((p) => p.value));
  const span = hi - lo || 1;
  const zero = ((0 - lo) / span) * 100;
  return `<div class="chart-bars${lo < 0 ? " has-neg" : ""}" aria-hidden="true">${c.points
    .map((p) => {
      const w = (Math.abs(p.value) / span) * 100;
      const left = p.value < 0 ? zero - w : zero;
      return `<div class="chart-row" title="${esc(`${p.label}: ${chartValue(c, p.value)}`)}"><span class="chart-lab">${esc(p.label)}</span><span class="chart-track"><span class="chart-bar${p.value < 0 ? " is-neg" : ""}" style="left:${left.toFixed(1)}%;width:${w.toFixed(1)}%"></span>${
        lo < 0 ? `<span class="chart-zero" style="left:${zero.toFixed(1)}%"></span>` : ""
      }</span><span class="chart-val">${esc(chartValue(c, p.value))}</span></div>`;
    })
    .join("")}</div>`;
}

export function renderChart(c: StoryChart | undefined): string {
  if (!c || c.points.length < 3) return "";
  const negative = c.points.some((p) => p.value < 0);
  return `<figure class="chart">${caption(c)}${c.kind === "time" && !negative ? columns(c) : bars(c)}${table(c)}</figure>`;
}
