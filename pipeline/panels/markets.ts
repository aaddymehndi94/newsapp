// Markets panel: end-of-day values with a 30-day chart, from sources that publish them openly.
//   Sensex, Nifty 50, S&P 500, Nasdaq: Google Finance quote pages (robots.txt allows them, and
//     Google's terms allow automated access that robots.txt permits). With window=1M each page
//     embeds the latest value and about a month of daily closes (without it, since early December
//     2026, only the day's intraday prices). NSE's archive files stopped answering us on 1 Dec.
//   GIFT Nifty: the Nifty 50 futures contract traded at NSE IX in GIFT City until 2:45 am IST,
//     read from Kotak Securities' public GIFT Nifty page (5paisa's as a fallback); both robots.txt
//     files allow it. Its chart is built from the value we read each morning.
//   US dollar in rupees: European Central Bank reference rates, via api.frankfurter.dev.
//   Gold (24 carat, ₹ per 10 g) and silver (₹ per kg): India Bullion and Jewellers Association.
//   Bitcoin: Coinbase Exchange public market data.
// Yahoo Finance, BSE, Cboe, Stooq, CNBC and MarketWatch refuse automated access, so they are not used.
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

// ───────────── Google Finance ─────────────

/**
 * Pull the latest value and the daily closes for one symbol out of a Google Finance quote page.
 * The page carries its data in AF_initDataCallback blocks; the daily series is the block for this
 * symbol whose points fall on many different dates (the intraday one is all one date).
 */
export function parseGoogleFinance(html: string, sym: string, exch: string): MarketPoint[] {
  const tag = `["${sym}","${exch}"]`;
  const blocks = html.split("AF_initDataCallback(").slice(1).map((b) => b.slice(0, b.indexOf("</script>")));
  let daily: MarketPoint[] = [];
  // [year, month, day, hour, minute|null, …, [utc offset]] then [value, …]
  const pt = /\[\[(\d{4}),(\d{1,2}),(\d{1,2}),(?:\d{1,2}|null),(?:\d{1,2}|null),(?:\d{1,2}|null),(?:\d{1,2}|null),\[-?\d+\]\],\[(-?\d+(?:\.\d+)?(?:E-?\d+)?),/g;
  for (const b of blocks) {
    if (!b.includes(tag)) continue;
    const byDate = new Map<string, number>();
    for (const m of b.matchAll(pt)) byDate.set(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, Number(m[4]));
    if (byDate.size >= 10 && byDate.size > daily.length) daily = [...byDate].map(([date, value]) => ({ date, value }));
  }
  // The live quote: [price, change, change%] right after the symbol and its name, then the
  // quote's epoch time and the exchange's UTC offset in seconds.
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const live = html.match(new RegExp(`\\["${esc(sym)}","${esc(exch)}"\\],"[^"]*",\\d+,null,\\[(-?[\\d.]+),[\\s\\S]{0,200}?\\[(\\d{10})\\],"[^"]+",(-?\\d+)`));
  if (live) {
    const value = Number(live[1]);
    const date = new Date((Number(live[2]) + Number(live[3])) * 1000).toISOString().slice(0, 10);
    if (Number.isFinite(value) && value > 0) {
      daily = daily.filter((p) => p.date !== date);
      daily.push({ date, value });
    }
  }
  return daily.sort((a, b) => a.date.localeCompare(b.date));
}

const GOOGLE: { id: string; name: string; sym: string; exch: string }[] = [
  { id: "sensex", name: "Sensex", sym: "SENSEX", exch: "INDEXBOM" },
  { id: "nifty50", name: "Nifty 50", sym: "NIFTY_50", exch: "INDEXNSE" },
  { id: "sp500", name: "S&P 500", sym: ".INX", exch: "INDEXSP" },
  { id: "nasdaq", name: "Nasdaq", sym: ".IXIC", exch: "INDEXNASDAQ" },
];

async function googleFinance(stored: Stored, today: string): Promise<MarketQuote[]> {
  const out = await mapLimit(GOOGLE, 2, async (g) => {
    const r = await fetchText(`https://www.google.com/finance/quote/${g.sym}:${g.exch}?hl=en&window=1M`, { timeoutMs: 30_000, maxBytes: 4_000_000 });
    const fresh = r.ok ? parseGoogleFinance(r.text, g.sym, g.exch) : [];
    if (!r.ok) log(`markets: google finance ${g.id} ${r.status}`);
    else if (fresh.length < 5) log(`markets: google finance ${g.id} sent ${fresh.length} closes (the page may have changed)`);
    stored[g.id] = mergeHistory(stored[g.id] ?? {}, fresh, today);
    return quoteFrom({ id: g.id, name: g.name, unit: "", decimals: 2, source: "Google Finance" }, asPoints(stored[g.id]));
  });
  return out.filter((q): q is MarketQuote => !!q);
}

// ───────────── GIFT Nifty ─────────────

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/**
 * The latest GIFT Nifty price and its previous close from a broker's page, which says it in a
 * sentence: "As on 07 Dec 2026, the GIFT Nifty is trading at 25994.5, up by 0.00% from the
 * previous close of 25994" (Kotak) or "As on 08 Dec 2026 02:44 AM , Gift Nifty live price:
 * 26,051.50 , down by -0.03 % from the previous close of 26,060.00" (5paisa).
 */
export function parseGiftNifty(html: string): { date: string; value: number; prevClose: number } | undefined {
  const text = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const num = "(\\d[\\d,]*(?:\\.\\d+)?)";
  const m = text.match(
    new RegExp(`As on (\\d{1,2}) (\\w{3})\\w* (\\d{4})[^,]{0,12},? (?:the )?GIFT Nifty (?:is trading at|live price:) ${num} ?, (?:up|down) by -?[\\d.]+ ?% from the previous close of ${num}`, "i"),
  );
  if (!m) return undefined;
  const month = MONTHS[m[2].toLowerCase()];
  const value = Number(m[4].replace(/,/g, ""));
  const prevClose = Number(m[5].replace(/,/g, ""));
  if (!month || !(value > 0) || !(prevClose > 0)) return undefined;
  return { date: `${m[3]}-${month}-${m[1].padStart(2, "0")}`, value, prevClose };
}

const GIFT_PAGES = [
  { url: "https://www.kotaksecurities.com/indices/global-indices/gift-nifty", source: "NSE IX via Kotak Securities" },
  { url: "https://www.5paisa.com/share-market-today/gift-nifty", source: "NSE IX via 5paisa" },
];

async function giftNifty(stored: Stored, today: string): Promise<MarketQuote | undefined> {
  for (const page of GIFT_PAGES) {
    const r = await fetchText(page.url, { timeoutMs: 30_000, maxBytes: 3_000_000 });
    const g = r.ok ? parseGiftNifty(r.text) : undefined;
    if (!g) {
      log(`markets: gift nifty ${new URL(page.url).host} ${r.ok ? "no price in the page" : r.status}`);
      continue;
    }
    stored.giftnifty = mergeHistory(stored.giftnifty ?? {}, [{ date: g.date, value: g.value }], today);
    const history = asPoints(stored.giftnifty).filter((p) => p.date >= monthBefore(g.date)).slice(-CHART_POINTS);
    const change = g.value - g.prevClose;
    return {
      id: "giftnifty",
      name: "GIFT Nifty",
      unit: "",
      decimals: 2,
      source: page.source,
      value: g.value,
      change,
      changePct: (change / g.prevClose) * 100,
      asOf: g.date,
      history: history.length ? history : [{ date: g.date, value: g.value }],
    };
  }
  return undefined;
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
  const [gf, gift, fx, metals, btc] = await Promise.all([
    safe("google finance", googleFinance(stored, today)),
    safe("gift nifty", giftNifty(stored, today)),
    safe("usdinr", usdInr()),
    safe("ibja", ibja()),
    safe("bitcoin", bitcoin()),
  ]);
  fs.mkdirSync(dataDir, { recursive: true });
  writeJson(file, stored);
  const byId = new Map([...(gf ?? []), gift, fx, ...(metals ?? []), btc].filter((q): q is MarketQuote => !!q).map((q) => [q.id, q]));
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
