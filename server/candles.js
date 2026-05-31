import { pairToYahooSymbol } from './watchlist.js';

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map();

export const TIMEFRAME_MS = {
  m15: 15 * 60 * 1000,
  h1: 60 * 60 * 1000,
  d1: 24 * 60 * 60 * 1000,
};

const YAHOO_CONFIG = {
  m15: { interval: '15m', range: '5d' },
  h1: { interval: '60m', range: '1mo' },
  d1: { interval: '1d', range: '3mo' },
};

async function fetchYahooChart(symbol, interval, range) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=${interval}&range=${range}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });

  if (!res.ok) throw new Error(`Yahoo Finance error ${res.status} for ${symbol}`);

  const json = await res.json();
  const result = json.chart?.result?.[0];
  if (!result) throw new Error(`No chart data for ${symbol}`);

  const timestamps = result.timestamp || [];
  const q = result.indicators?.quote?.[0] || {};

  return timestamps.map((ts, i) => ({
    timestamp: ts * 1000,
    open: q.open?.[i],
    high: q.high?.[i],
    low: q.low?.[i],
    close: q.close?.[i],
    volume: q.volume?.[i] || 0,
  })).filter((c) => c.open != null && c.close != null);
}

export async function fetchCandles(pair, timeframe) {
  const key = `${pair}:${timeframe}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  const symbol = pairToYahooSymbol(pair);
  const cfg = YAHOO_CONFIG[timeframe];
  const candles = await fetchYahooChart(symbol, cfg.interval, cfg.range);

  cache.set(key, { at: Date.now(), data: candles });
  return candles;
}

export function getPreviousDayLevels(dailyCandles) {
  const valid = dailyCandles.filter((c) => c.close != null);
  if (valid.length < 2) return null;

  const prev = valid[valid.length - 2];
  return {
    pdh: prev.high,
    pdl: prev.low,
    date: new Date(prev.timestamp),
  };
}

export function getClosedCandles(candles, timeframeMs) {
  const now = Date.now();
  return candles.filter((c) => c.timestamp + timeframeMs <= now);
}

export function candleActivity(c) {
  if (c.volume > 0) return c.volume;
  return Math.abs(c.close - c.open) + (c.high - c.low);
}
