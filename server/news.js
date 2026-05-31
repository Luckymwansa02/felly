import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.join(__dirname, '../data/ff_calendar_cache.json');

const FF_SOURCES = [
  'https://nfs.faireconomy.media/ff_calendar_thisweek.xml',
  'https://nfs.faireconomy.media/ff_calendar_thisweek.csv',
  'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
];

const CACHE_TTL_MS = 30 * 60 * 1000;
let cachedEvents = null;
let cachedAt = 0;

function clean(value) {
  if (!value) return '';
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function parseTimeTo24h(t) {
  const m = clean(t).match(/(\d+):(\d+)\s*(am|pm)/i);
  if (!m) return '12:00:00';
  let h = parseInt(m[1], 10);
  const min = m[2];
  if (m[3].toLowerCase() === 'pm' && h < 12) h += 12;
  if (m[3].toLowerCase() === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${min}:00`;
}

function parseFFDateTime(dateStr, timeStr) {
  const d = clean(dateStr);
  const [mm, dd, yyyy] = d.split('-');
  const time = parseTimeTo24h(timeStr || '12:00pm');
  // Forex Factory calendar times are US Eastern
  const iso = `${yyyy}-${mm}-${dd}T${time}-04:00`;
  return new Date(iso).getTime();
}

function loadDiskCache() {
  try {
    if (!fs.existsSync(CACHE_FILE)) return null;
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function saveDiskCache(events) {
  try {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify({ savedAt: Date.now(), events }));
  } catch {
    /* ignore */
  }
}

function mergeEvents(existing, incoming) {
  const map = new Map();
  for (const e of [...(existing || []), ...incoming]) {
    const key = `${e.country}|${e.title}|${e.date}|${e.time || ''}`;
    map.set(key, e);
  }
  return [...map.values()];
}

function parseCsv(text) {
  const lines = text.trim().split('\n');
  const events = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = [];
    let cur = '';
    let inQuote = false;
    for (const ch of lines[i]) {
      if (ch === '"') { inQuote = !inQuote; continue; }
      if (ch === ',' && !inQuote) { cols.push(cur); cur = ''; continue; }
      cur += ch;
    }
    cols.push(cur);
    if (cols.length < 5) continue;

    events.push({
      title: cols[0],
      country: cols[1],
      date: cols[2],
      time: cols[3],
      impact: cols[4],
      forecast: cols[5] || '',
      previous: cols[6] || '',
      actual: '',
    });
  }
  return events;
}

function parseXml(text) {
  const events = [];
  const eventRegex = /<event>([\s\S]*?)<\/event>/gi;
  let match;

  while ((match = eventRegex.exec(text)) !== null) {
    const block = match[1];
    const get = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return m ? clean(m[1]) : '';
    };

    events.push({
      title: get('title'),
      country: get('country'),
      date: get('date'),
      time: get('time'),
      impact: get('impact'),
      forecast: get('forecast'),
      previous: get('previous'),
      actual: get('actual'),
    });
  }
  return events;
}

function normalizeEvents(raw) {
  return raw.map((e, i) => {
    let timestamp;
    if (String(e.date).includes('T')) {
      timestamp = new Date(e.date).getTime();
    } else {
      timestamp = parseFFDateTime(e.date, e.time);
    }

    return {
      eventId: `${e.country}-${e.date}-${e.time || ''}-${i}`,
      currency: e.country,
      title: e.title,
      impact: clean(e.impact),
      timestamp,
      actual: e.actual || '',
      forecast: e.forecast || '',
      previous: e.previous || '',
    };
  });
}

async function fetchFromSource(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
  });

  if (!res.ok) throw new Error(`${res.status}`);
  const text = await res.text();

  if (url.endsWith('.json')) return JSON.parse(text);
  if (url.endsWith('.csv')) return parseCsv(text);
  if (url.endsWith('.xml')) return parseXml(text);
  throw new Error('Unknown format');
}

async function fetchFFCalendar() {
  const disk = loadDiskCache();
  let merged = disk?.events || [];

  for (const url of FF_SOURCES) {
    try {
      const data = await fetchFromSource(url);
      if (!Array.isArray(data) || data.length === 0) continue;
      merged = mergeEvents(merged, data);
      saveDiskCache(merged);
      return normalizeEvents(merged);
    } catch (err) {
      console.warn(`FF source failed (${url.split('/').pop()}):`, err.message);
    }
  }

  if (merged.length) {
    console.warn('Using cached Forex Factory calendar');
    return normalizeEvents(merged);
  }

  throw new Error('Unable to load Forex Factory calendar');
}

export async function fetchHighImpactNews(maxAgeDays = 30) {
  if (cachedEvents && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedEvents;
  }

  const now = Date.now();
  const cutoffPast = now - maxAgeDays * 24 * 60 * 60 * 1000;
  const cutoffFuture = now + 7 * 24 * 60 * 60 * 1000;
  const allEvents = await fetchFFCalendar();

  // High impact within past month OR upcoming week (calendar catalysts)
  cachedEvents = allEvents.filter(
    (e) =>
      e.impact === 'High' &&
      e.timestamp > 0 &&
      e.timestamp >= cutoffPast &&
      e.timestamp <= cutoffFuture
  );
  cachedAt = Date.now();
  return cachedEvents;
}

export function getNewsForPair(events, pair) {
  const [base, quote] = pair.split('/');
  return events.filter((e) => e.currency === base || e.currency === quote);
}

export function scoreNews(newsEvents) {
  if (newsEvents.length === 0) return 0;

  const now = Date.now();
  let score = 0;
  let bestRecency = Infinity;

  for (const e of newsEvents) {
    const ageDays = Math.abs(now - e.timestamp) / (24 * 60 * 60 * 1000);
    bestRecency = Math.min(bestRecency, ageDays);

    if (e.timestamp <= now) {
      if (ageDays <= 7) score += 2;
      else if (ageDays <= 30) score += 1;
    } else if (ageDays <= 3) {
      score += 1.5;
    }
  }

  score = Math.min(4, score);
  if (bestRecency <= 3) score += 1;
  return Math.min(4, score);
}
