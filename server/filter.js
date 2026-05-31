import {
  fetchCandles,
  getPreviousDayLevels,
  getClosedCandles,
  candleActivity,
  TIMEFRAME_MS,
} from './candles.js';
import { getNewsForPair, scoreNews } from './news.js';

function detectH1Breakout(closedH1, pdh, pdl) {
  for (let i = closedH1.length - 1; i >= 0; i--) {
    const c = closedH1[i];

    if (c.close > pdh && c.high >= pdh) {
      return {
        type: 'PDH',
        label: 'CONFIRMED PDH BREAK (H1 CLOSE)',
        candle: c,
        level: pdh,
      };
    }

    if (c.close < pdl && c.low <= pdl) {
      return {
        type: 'PDL',
        label: 'CONFIRMED PDL BREAK (H1 CLOSE)',
        candle: c,
        level: pdl,
      };
    }
  }
  return null;
}

function checkVolumeCluster(m15Candles) {
  const closed = getClosedCandles(m15Candles, TIMEFRAME_MS.m15);
  if (closed.length < 24) return { valid: false, score: 0, detail: 'Insufficient M15 data' };

  const volumes = closed.map(candleActivity);
  const avg20 = volumes.slice(-21, -1).reduce((a, b) => a + b, 0) / 20;
  if (avg20 <= 0) return { valid: false, score: 0, detail: 'No volume data' };

  for (let len = 4; len >= 3; len--) {
    const cluster = volumes.slice(-len);
    const totalVol = cluster.reduce((a, b) => a + b, 0);
    const eachAbove = cluster.every((v) => v > avg20 * 1.2);
    const totalAbove = totalVol > avg20 * len * 1.8;

    if (eachAbove || totalAbove) {
      const ratio = totalVol / (avg20 * len);
      let score = 2;
      if (eachAbove && len === 4) score = 3;
      else if (eachAbove) score = 2.5;
      else if (ratio > 2.2) score = 2.5;

      return {
        valid: true,
        score,
        detail: eachAbove
          ? `${len} consecutive M15 candles > 1.2× avg volume`
          : `Cluster volume ${ratio.toFixed(2)}× average`,
        clusterSize: len,
        avgRatio: ratio,
      };
    }
  }

  return { valid: false, score: 0, detail: 'No volume cluster detected' };
}

export async function analyzePair(pair, newsEvents) {
  try {
    const [daily, h1, m15] = await Promise.all([
      fetchCandles(pair, 'd1'),
      fetchCandles(pair, 'h1'),
      fetchCandles(pair, 'm15'),
    ]);

    const levels = getPreviousDayLevels(daily);
    if (!levels) return null;

    const closedH1 = getClosedCandles(h1, TIMEFRAME_MS.h1);
    const breakout = detectH1Breakout(closedH1, levels.pdh, levels.pdl);
    if (!breakout) return null;

    const volume = checkVolumeCluster(m15);
    if (!volume.valid) return null;

    const pairNews = getNewsForPair(newsEvents, pair);
    if (pairNews.length === 0) return null;

    const newsScore = scoreNews(pairNews);
    const totalScore = 3 + volume.score + newsScore;
    if (totalScore < 7) return null;

    return {
      pair,
      direction: breakout.type,
      label: breakout.label,
      pdh: levels.pdh,
      pdl: levels.pdl,
      breakLevel: breakout.level,
      h1Close: breakout.candle.close,
      h1Time: new Date(breakout.candle.timestamp).toISOString(),
      volume: {
        detail: volume.detail,
        clusterSize: volume.clusterSize,
        avgRatio: volume.avgRatio,
      },
      news: pairNews.slice(0, 5).map((e) => ({
        title: e.title,
        currency: e.currency,
        impact: e.impact,
        time: e.timestamp ? new Date(e.timestamp).toISOString() : null,
        actual: e.actual,
        forecast: e.forecast,
      })),
      score: Math.round(totalScore * 10) / 10,
    };
  } catch (err) {
    console.error(`Error analyzing ${pair}:`, err.message);
    return null;
  }
}

export async function runFilter(pairs, newsEvents, onProgress) {
  const results = [];

  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    if (onProgress) onProgress(pair, i + 1, pairs.length);
    const result = await analyzePair(pair, newsEvents);
    if (result) results.push(result);
    await new Promise((r) => setTimeout(r, 350));
  }

  return results.sort((a, b) => b.score - a.score);
}
