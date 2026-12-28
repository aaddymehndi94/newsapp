// Markets panel: end-of-day values with a 30-day chart, from sources that publish them openly.
//   Sensex, Nifty 50: Screener.in's chart data (a month of closes), then Upstox's and 5paisa's
//     index pages. S&P 500, Nasdaq: CNBC's quote pages, with the St. Louis Fed's daily closes for
//     the chart. GIFT Nifty: 5paisa's page, then Kotak Securities'; its chart is built from the
//     value we read each morning. All of them are pages robots.txt opens to every reader.
//   US dollar in rupees: European Central Bank reference rates, via api.frankfurter.dev.
//   Gold (24 carat, ₹ per 10 g) and silver (₹ per kg): India Bullion and Jewellers Association.
//   Bitcoin: Coinbase Exchange public market data.
// Google Finance (bot check since mid-December 2026), Yahoo Finance, BSE, NSE, Cboe, Stooq and
// Investing.com refuse automated access, so they are not used.
import fs from "node:fs";
import path from "node:path";
import type { MarketPoint, MarketQuote, MarketsPanel } from "../../site/types.ts";
import { fetchText, log, mapLimit, readJson, writeJson } from "../util.ts";

const CHART_POINTS = 30;

/** Build a quote from a date-ascending history: latest value and the change from the one before. */
export function quoteFrom(
  base: Omit<MarketQuote, "value" | "change" | "changePct" | "asOf" | "history">,
  history: MarketPoint[],
): MarketQuote | undefined {
  const h = history.filter((p) => Number.isFinite(p.value) && p.value > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (h.length < 2) return undefined;
  const last = h[h.length - 1];
  const prev = h[h.length - 2];
  const change = last.value - prev.value;
  return {
    ...base,
    value: last.value,
    change,
    changePct: (change / prev.value) * 100,
    asOf: last.date,
    // The same calendar month for every quote, so the charts and "since" figures line up.
    history: h.filter((p) => p.date >= monthBefore(last.date)).slice(-CHART_POINTS),
  };
}

const monthBefore = (iso: string) => new Date(Date.parse(iso) - 30 * 86400e3).toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// ───────────── Stored history ─────────────
// Every close we read is kept in data/markets/history.json (committed with each edition), so a
// source that sends a short or gappy series, or fails for a day, still has its month of closes.

type Stored = Record<string, Record<string, number>>;
const KEEP_DAYS = 60;

/** Fold freshly fetched closes into the stored ones (fresh values win) and drop the old ones. */
export function mergeHistory(stored: Record<string, number>, fresh: MarketPoint[], today: string): Record<string, number> {
  const cutoff = new Date(Date.parse(today) - KEEP_DAYS * 86400e3).toISOString().slice(0, 10);
  const out: Record<string, number> = {};
  for (const [d, v] of Object.entries(stored)) if (d >= cutoff) out[d] = v;
  for (const p of fresh) if (p.date >= cutoff && Number.isFinite(p.value) && p.value > 0) out[p.date] = p.value;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

const asPoints = (days: Record<string, number> | undefined): MarketPoint[] =>
  Object.entries(days ?? {}).map(([date, value]) => ({ date, value }));

/** A quote more than five days old (a long weekend plus a holiday) is stale: leave it off. */
export function isStale(asOf: string, today: string): boolean {
  return Date.parse(today) - Date.parse(asOf) > 5 * 86400e3;
}

const todayIst = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// ───────────── Indices ─────────────
// Every index has several independent sources, tried in order until one gives a current value.
// One scraped source per index is what broke this board three times (NSE's archive on 1 Dec,
// Google Finance's pages on 5 Dec, its "Verifying…" bot check from 14 Dec 2026): never go back to
// one. When all of an index's sources fail, its last stored close is shown with its date until it
// is stale, and the run is marked failed after publishing (pipeline/health.ts).

/** Screener.in's chart data: about a month of daily closes, as published by the exchange. */
export function parseScreener(json: string): MarketPoint[] {
  try {
    const sets = (JSON.parse(json) as { datasets?: { metric?: string; values?: unknown[][] }[] }).datasets ?? [];
    const price = sets.find((d) => d.metric === "Price")?.values ?? [];
    return price.flatMap(([date, value]) => {
      const v = Number(value);
      return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && v > 0 ? [{ date, value: v }] : [];
    });
  } catch {
    return [];
  }
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/**
 * The latest value and previous close from a broker's page, which says them in a sentence:
 * "As on 28 Dec 2026, the BSE SENSEX is trading at ₹82,519.08, up by 0.41% from the previous close
 * of ₹82,179.20" (Upstox), "As on 07 Dec 2026, the GIFT Nifty is trading at 25994.5, up by 0.00%
 * from the previous close of 25994" (Kotak) or "As on 08 Dec 2026 02:44 AM , Gift Nifty live price:
 * 26,051.50 , down by -0.03 % from the previous close of 26,060.00" (5paisa). `name` is a pattern.
 */
export function parseBroker(html: string, name: string): { date: string; value: number; prevClose: number } | undefined {
  const text = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#8377;|₹/g, "").replace(/\s+/g, " ");
  const num = "(\\d[\\d,]*(?:\\.\\d+)?)";
  const m = text.match(
    new RegExp(`As on (\\d{1,2}) (\\w{3})\\w*,? (\\d{4})[^,]{0,12},? (?:the )?(?:${name}) (?:is trading at|live price:) ?${num} ?, (?:up|down) by -?[\\d.]+ ?% from the previous close of ${num}`, "i"),
  );
  if (!m) return undefined;
  const month = MONTHS[m[2].toLowerCase()];
  const value = Number(m[4].replace(/,/g, ""));
  const prevClose = Number(m[5].replace(/,/g, ""));
  if (!month || !(value > 0) || !(prevClose > 0)) return undefined;
  return { date: `${m[3]}-${month}-${m[1].padStart(2, "0")}`, value, prevClose };
}

export const parseGiftNifty = (html: string) => parseBroker(html, "GIFT Nifty");

/** CNBC's quote page: the last close, its date and the day's change. */
export function parseCnbc(html: string): { date: string; value: number; prevClose: number } | undefined {
  const field = (k: string) => html.match(new RegExp(`"${k}":"([^"]*)"`))?.[1];
  const n = (s: string | undefined) => (s === undefined ? NaN : s === "UNCH" ? 0 : Number(s.replace(/[,+]/g, "")));
  const value = n(field("last"));
  const change = n(field("change"));
  const date = field("last_time")?.slice(0, 10) ?? "";
  if (!(value > 0) || !Number.isFinite(change) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  return { date, value, prevClose: value - change };
}

/** The St. Louis Fed's CSV of daily closes (a day behind for the S&P 500). */
export function parseFred(csv: string): MarketPoint[] {
  return csv.split(/\r?\n/).slice(1).flatMap((l) => {
    const [date, v] = l.split(",");
    const value = Number(v);
    return /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") && value > 0 ? [{ date, value }] : [];
  });
}

interface IndexSource {
  /** Credited on the tile. */
  source: string;
  url: string;
  /** Closes in the page: a history, or the last close (with the one before it). */
  read: (body: string) => { points: MarketPoint[]; prevClose?: number };
  /** Only fills in the chart: never enough by itself, and always read. */
  historyOnly?: boolean;
}

const history = (parse: (b: string) => MarketPoint[]) => (b: string) => ({ points: parse(b) });
const latest = (parse: (b: string) => { date: string; value: number; prevClose: number } | undefined) => (b: string) => {
  const q = parse(b);
  return q ? { points: [{ date: q.date, value: q.value }], prevClose: q.prevClose } : { points: [] };
};
const screener = (id: number): IndexSource => ({ source: "Screener.in", url: `https://www.screener.in/api/company/${id}/chart/?days=30`, read: history(parseScreener) });
const broker = (source: string, url: string, name: string): IndexSource => ({ source, url, read: latest((b) => parseBroker(b, name)) });
const fred = (series: string): IndexSource => ({
  source: "Federal Reserve Bank of St. Louis",
  url: `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${series}&cosd=${new Date(Date.now() - 45 * 86400e3).toISOString().slice(0, 10)}`,
  read: history(parseFred),
  historyOnly: true,
});

const SENSEX = "(?:S&(?:amp;)?P )?BSE SENSEX";
const INDICES: { id: string; name: string; sources: IndexSource[] }[] = [
  {
    id: "sensex",
    name: "Sensex",
    sources: [
      screener(1272593),
      broker("Upstox", "https://upstox.com/indices/sensex-share-price/", SENSEX),
      broker("5paisa", "https://www.5paisa.com/share-market-today/bse-sensex", SENSEX),
    ],
  },
  {
    id: "nifty50",
    name: "Nifty 50",
    sources: [
      screener(1272594),
      broker("Upstox", "https://upstox.com/indices/nifty-50-share-price/", "Nifty 50"),
      broker("5paisa", "https://www.5paisa.com/share-market-today/nifty-50", "Nifty 50"),
    ],
  },
  { id: "sp500", name: "S&P 500", sources: [fred("SP500"), { source: "CNBC", url: "https://www.cnbc.com/quotes/.SPX", read: latest(parseCnbc) }] },
  { id: "nasdaq", name: "Nasdaq", sources: [fred("NASDAQCOM"), { source: "CNBC", url: "https://www.cnbc.com/quotes/.IXIC", read: latest(parseCnbc) }] },
  {
    // The Nifty 50 futures contract at NSE IX in GIFT City, traded until 2:45 am IST.
    id: "giftnifty",
    name: "GIFT Nifty",
    sources: [
      broker("NSE IX via 5paisa", "https://www.5paisa.com/share-market-today/gift-nifty", "GIFT Nifty"),
      broker("NSE IX via Kotak Securities", "https://www.kotaksecurities.com/indices/global-indices/gift-nifty", "GIFT Nifty"),
    ],
  },
];

type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; text: string }>;
const fetchPage: Fetcher = (url) => fetchText(url, { timeoutMs: 25_000, maxBytes: 4_000_000 });

/**
 * One index: its sources in order until one gives a value no more than four days old (a weekend
 * and a holiday), merged into the stored closes. With none, the stored closes stand.
 */
export async function readIndex(ix: { id: string; name: string; sources: IndexSource[] }, stored: Stored, today: string, get: Fetcher = fetchPage): Promise<MarketQuote | undefined> {
  let credit = "";
  let prev: { date: string; value: number } | undefined;
  for (const s of ix.sources) {
    const r = await get(s.url);
    const { points, prevClose } = r.ok ? s.read(r.text) : { points: [] as MarketPoint[], prevClose: undefined };
    if (!points.length) {
      log(`markets: ${ix.id} from ${s.source}: ${r.ok ? "no values in the page" : r.status}`);
      continue;
    }
    stored[ix.id] = mergeHistory(stored[ix.id] ?? {}, points, today);
    const last = points.reduce((a, p) => (p.date > a.date ? p : a));
    if (s.historyOnly) {
      credit ||= s.source;
      continue;
    }
    if (prevClose) prev = { date: last.date, value: prevClose };
    credit = s.source;
    if (Date.parse(today) - Date.parse(last.date) <= 4 * 86400e3) break;
    log(`markets: ${ix.id} from ${s.source} is old (${last.date}); trying the next source`);
  }
  const pts = asPoints(stored[ix.id]);
  const base = { id: ix.id, name: ix.name, unit: "", decimals: 2, source: credit || "last stored close" };
  const q = quoteFrom(base, pts);
  // A page that states the previous close beats our own last stored value, which may be older.
  const lastPt = pts.sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (prev && lastPt && prev.date === lastPt.date) {
    const change = lastPt.value - prev.value;
    const hist = q?.history ?? [lastPt];
    return { ...base, value: lastPt.value, change, changePct: (change / prev.value) * 100, asOf: lastPt.date, history: hist };
  }
  return q;
}

async function indices(stored: Stored, today: string): Promise<MarketQuote[]> {
  const out = await mapLimit(INDICES, 5, (ix) =>
    readIndex(ix, stored, today).catch((e) => {
      log(`markets: ${ix.id} failed: ${(e as Error).message}`);
      return undefined;
    }),
  );
  return out.filter((q): q is MarketQuote => !!q);
}

// ───────────── ECB (Frankfurter) ─────────────

async function usdInr(): Promise<MarketQuote | undefined> {
  const start = ymd(new Date(Date.now() - 50 * 86400e3));
  // The API sometimes takes 15 seconds or more to answer: wait longer, and ask twice.
  const url = `https://api.frankfurter.dev/v1/${start}..?base=USD&symbols=INR`;
  let r = await fetchText(url, { accept: "application/json", timeoutMs: 45_000 });
  if (!r.ok) r = await fetchText(url, { accept: "application/json", timeoutMs: 45_000 });
  if (!r.ok) throw new Error(`frankfurter ${r.status}`);
  const j = JSON.parse(r.text) as { rates: Record<string, { INR?: number }> };
  const hist = Object.entries(j.rates)
    .filter(([, v]) => typeof v.INR === "number")
    .map(([date, v]) => ({ date, value: v.INR! }));
  return quoteFrom({ id: "usdinr", name: "USD/INR", unit: "₹", decimals: 2, source: "European Central Bank" }, hist);
}

// ───────────── IBJA ─────────────

/** IBJA's home page carries its recent daily rates as JSON in hidden inputs. */
export function parseIbja(html: string): { gold: MarketPoint[]; silver: MarketPoint[] } {
  const grab = (name: string) => {
    const m = html.match(new RegExp(`name="${name}"[^>]*value="([^"]*)"`));
    if (!m) return undefined;
    const txt = m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
    try {
      return JSON.parse(txt) as Record<string, unknown[]>;
    } catch {
      return undefined;
    }
  };
  const toPoints = (labels: unknown[] | undefined, values: unknown[] | undefined): MarketPoint[] => {
    if (!labels || !values) return [];
    return labels.flatMap((l, i) => {
      const m = String(l).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      const v = Number(values[i]);
      return m && Number.isFinite(v) && v > 0 ? [{ date: `${m[3]}-${m[2]}-${m[1]}`, value: v }] : [];
    });
  };
  const g = grab("HdnGold");
  const s = grab("HdnSilver");
  return { gold: toPoints(g?.labels, g?.purity999), silver: toPoints(s?.labels, s?.silverRate) };
}

async function ibja(): Promise<MarketQuote[]> {
  const r = await fetchText("https://ibjarates.com/", { timeoutMs: 30_000 });
  if (!r.ok) throw new Error(`ibja ${r.status}`);
  const { gold, silver } = parseIbja(r.text);
  return [
    quoteFrom({ id: "gold", name: "Gold 24K", unit: "₹", per: "per 10 g", decimals: 0, source: "IBJA" }, gold),
    quoteFrom({ id: "silver", name: "Silver", unit: "₹", per: "per kg", decimals: 0, source: "IBJA" }, silver),
  ].filter((q): q is MarketQuote => !!q);
}

// ───────────── Coinbase ─────────────

async function bitcoin(): Promise<MarketQuote | undefined> {
  const r = await fetchText("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400", {
    accept: "application/json",
    timeoutMs: 20_000,
  });
  if (!r.ok) throw new Error(`coinbase ${r.status}`);
  // [time, low, high, open, close, volume], newest first; the newest is today's, still open.
  const rows = JSON.parse(r.text) as number[][];
  const hist = rows.map((c) => ({ date: ymd(new Date(c[0] * 1000)), value: c[4] }));
  const q = quoteFrom({ id: "bitcoin", name: "Bitcoin", unit: "$", decimals: 0, source: "Coinbase" }, hist);
  if (!q) return q;
  // Bitcoin never closes, so its change is over the last 24 hours, from hourly candles.
  const hr = await fetchText("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600", { accept: "application/json", timeoutMs: 20_000 });
  if (hr.ok) {
    const hrs = JSON.parse(hr.text) as number[][];
    const latest = hrs[0];
    const dayAgo = latest && hrs.find((c) => c[0] <= latest[0] - 86400);
    if (latest && dayAgo) {
      const change = latest[4] - dayAgo[4];
      q.value = latest[4];
      q.change = change;
      q.changePct = (change / dayAgo[4]) * 100;
      q.history[q.history.length - 1] = { ...q.history[q.history.length - 1], value: latest[4] };
    }
  }
  return q;
}

export async function marketsPanel(dataDir: string): Promise<MarketsPanel | undefined> {
  const safe = async <T>(name: string, p: Promise<T>): Promise<T | undefined> => {
    try {
      return await p;
    } catch (e) {
      log(`markets: ${name} failed: ${(e as Error).message}`);
      return undefined;
    }
  };
  const file = path.join(dataDir, "history.json");
  const stored: Stored = readJson<Stored>(file) ?? {};
  const today = todayIst();
  const [ix, fx, metals, btc] = await Promise.all([
    safe("indices", indices(stored, today)),
    safe("usdinr", usdInr()),
    safe("ibja", ibja()),
    safe("bitcoin", bitcoin()),
  ]);
  fs.mkdirSync(dataDir, { recursive: true });
  writeJson(file, stored);
  const byId = new Map([...(ix ?? []), fx, ...(metals ?? []), btc].filter((q): q is MarketQuote => !!q).map((q) => [q.id, q]));
  // Board order: India (GIFT Nifty hints at how the Nifty opens), then the US, then money and
  // metals, then crypto. A quote that stopped updating is left off rather than shown as today's.
  const quotes = ["sensex", "nifty50", "giftnifty", "sp500", "nasdaq", "usdinr", "gold", "silver", "bitcoin"].flatMap((id) => {
    const q = byId.get(id);
    if (!q) return [];
    if (isStale(q.asOf, today)) {
      log(`markets: ${id} left off, last value is from ${q.asOf}`);
      return [];
    }
    return [q];
  });
  if (quotes.length === 0) return undefined;
  return { fetchedAt: new Date().toISOString(), quotes };
}
