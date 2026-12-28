// The edition data contract (docs/superpowers/specs/2026-11-24-meridian-design.md).
// Type-only module: safe under Node's type stripping.

export type SectionId =
  | "india"
  | "world"
  | "business"
  | "science-tech"
  | "sports"
  | "health-environment"
  | "bengaluru"
  | "chennai"
  | "delhi"
  | "hyderabad"
  | "kochi"
  | "kolkata"
  | "mumbai"
  | "weather"
  | "markets"
  | "startups"
  | "ai-software"
  | "entertainment";

export type Leaning = "left" | "centre-left" | "centre" | "centre-right" | "right";

export interface StoryImage {
  url: string;
  credit: string;
  sourceUrl: string;
  alt: string;
  width?: number;
  height?: number;
  kind: "outlet" | "wikimedia";
  /** When the report the picture came from was published (ISO): pictures are dated, as the
   *  Ministry of I&B's advisory to digital publishers of 2 Nov 2026 asks. */
  published?: string;
}

export interface StoryChart {
  title: string;
  unit: string;
  /** "time": one measure over time, oldest first (columns); "compare": side by side (bars). */
  kind: "time" | "compare";
  points: { label: string; value: number }[];
  /** Who published the figures. */
  note: string;
}

export interface StoryVideo {
  youtubeId: string;
  title: string;
  channel: string;
}

export interface StorySource {
  outlet: string;
  /** In English; for an outlet in another language, our translation of its headline. */
  title: string;
  url: string;
  leaning?: Leaning;
  /** The outlet's language when it isn't English (ISO 639-1). */
  lang?: string;
}

export interface Perspective {
  label: string;
  summary: string;
  outlets: string[];
}

export interface Story {
  id: string;
  section: SectionId;
  /** What it is about, whatever its section (pipeline/editor.ts, TOPICS; since 29 Dec 2026). */
  topic?: string;
  rank: number;
  headline: string;
  dek: string;
  summary: string;
  body: string[];
  keyFacts: string[];
  background?: string;
  /** The background is "The story so far" on a running story, shown before the body. */
  storySoFar?: boolean;
  /** The editor's id for the running story this belongs to (same id across editions). */
  saga?: string;
  /** Older stories only (folded into paragraph 2 since 2026-11-26). */
  whyItMatters?: string;
  whatNext?: string;
  /** A note shown on stories about Anthropic, which makes the AI that writes this site. */
  disclosure?: string;
  readingGrade?: number;
  /** Older stories only (24 Nov to 28 Dec 2026). The under-reported piece: an analysis built on one outlet's reporting. */
  special?: { kind: "under-reported"; label: string; basedOn: string[] };
  /** The under-reported piece: what we could not check ourselves. */
  notChecked?: string;
  /** Errors fixed after publication, oldest first; each is shown on the story and on /corrections/. */
  corrections?: Correction[];
  perspectives?: Perspective[];
  dateline?: string;
  developing?: boolean;
  image?: StoryImage;
  /** Figures from the sources drawn as a small bar chart (every value checked against them). */
  chart?: StoryChart;
  video?: StoryVideo;
  sources: StorySource[];
  tags: string[];
  readingMinutes: number;
}

export interface Correction {
  /** When the fix was made (YYYY-MM-DD, IST). */
  date: string;
  /** What was wrong and what is right, in one or two sentences. */
  text: string;
}

export interface EditionSection {
  id: SectionId;
  name: string;
  storyIds: string[];
}

export interface Edition {
  id: string;
  date: string;
  slot: "morning" | "evening";
  publishedAt: string;
  lead: string[];
  sections: EditionSection[];
  stories: Story[];
  stats: { feedsScanned: number; itemsSeen: number; pagesRead: number; costUsd: number; costByStage?: Record<string, number>; costFullPrice?: Record<string, number>; feedsTried?: number; feedsFailed?: string[]; windowHours?: number; coverageAdded?: Record<string, string[]>; translated?: number; languageCredits?: number };
  /** Data panels (weather, markets, deals, tech lists, films) shown inside their sections. */
  panels?: Panels;
  /** Fixtures only (not part of the pipeline contract): marks invented sample content. */
  fixture?: boolean;
}

// ───────────── data panels ─────────────
// Facts fetched from data services at edition time (not written by the model, except the
// one-line "what it is" notes on tech items). Each panel is optional and renders inside the
// section named in PANEL_SECTION.

export interface DayForecast {
  date: string;
  max: number;
  min: number;
  /** WMO weather code (Open-Meteo). */
  code: number;
  rainChance: number;
}

export interface WeatherCity {
  name: string;
  lat: number;
  lon: number;
  today: DayForecast;
  tomorrow?: DayForecast;
  /** CPCB-style AQI estimated from modelled PM2.5 / PM10 (24 h means). */
  aqi?: { value: number; category: string; pm25: number; pm10: number };
}

export interface SatelliteImage {
  url: string;
  width: number;
  height: number;
  /** ISO time of the satellite scan. */
  time: string;
  /** [south, west, north, east] in degrees; the image is a plain lat/lon grid. */
  bbox: [number, number, number, number];
  credit: string;
}

export interface WeatherPanel {
  fetchedAt: string;
  cities: WeatherCity[];
  satellite?: SatelliteImage;
}

export interface MarketPoint {
  date: string;
  value: number;
}

export interface MarketQuote {
  id: string;
  name: string;
  /** "₹", "$" or "" — shown before the value. */
  unit: string;
  /** Shown after the value, e.g. "per 10 g". */
  per?: string;
  decimals: number;
  value: number;
  change: number;
  changePct: number;
  /** Date (YYYY-MM-DD) the value is for. */
  asOf: string;
  history: MarketPoint[];
  source: string;
}

export interface MarketsPanel {
  fetchedAt: string;
  quotes: MarketQuote[];
}

export interface RepoItem {
  name: string;
  url: string;
  stars: number;
  /** Stars a day: gained today when `today` is set, else its average since it was created. */
  perDay?: number;
  /** Stars gained in the day before the edition, from GitHub's trending page. */
  today?: number;
  language?: string;
  createdAt: string;
  what: string;
}

export interface ModelItem {
  name: string;
  url: string;
  likes: number;
  downloads: number;
  task?: string;
  what: string;
}

export interface ToolItem {
  name: string;
  url: string;
  discussionUrl: string;
  points: number;
  comments: number;
  what: string;
}

export interface TechPanel {
  fetchedAt: string;
  repos: RepoItem[];
  models: ModelItem[];
  tools: ToolItem[];
}

export interface Movie {
  /** YouTube video ID of the trailer. */
  trailer?: string;
  title: string;
  date: string;
  url: string;
  poster?: string;
  language?: string;
}

export interface DealItem {
  company: string;
  kind: "funding" | "acquisition" | "ipo" | "fund" | "shutdown";
  /** As the report prints it. */
  amount?: string;
  what: string;
  /** Lead investor, or the buyer. */
  by?: string;
  url: string;
  outlet: string;
}

export interface ProgrammeItem {
  name: string;
  what: string;
  deadline?: string;
  url: string;
  outlet: string;
}

export interface StartupsPanel {
  fetchedAt: string;
  deals: DealItem[];
  programmes: ProgrammeItem[];
}

export interface CulturePanel {
  fetchedAt: string;
  nowShowing?: Movie[];
  comingSoon?: Movie[];
}

export interface Panels {
  weather?: WeatherPanel;
  markets?: MarketsPanel;
  startups?: StartupsPanel;
  tech?: TechPanel;
  culture?: CulturePanel;
}
