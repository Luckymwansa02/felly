import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ALL_PAIRS, WATCHLIST_BY_CURRENCY } from './watchlist.js';
import { fetchHighImpactNews } from './news.js';
import { runFilter } from './filter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, '../public');
const PORT = Number(process.env.PORT) || 3000;

const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

let scanState = {
  running: false,
  lastRun: null,
  results: [],
  error: null,
  progress: null,
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(data));
}

function serveStatic(req, res) {
  let filePath = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  filePath = path.join(PUBLIC, filePath);

  if (!filePath.startsWith(PUBLIC)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'text/plain' });
    res.end(data);
  });
}

async function handleScan(res, asyncMode) {
  if (scanState.running) {
    return sendJson(res, 409, { error: 'Scan already in progress', running: true });
  }

  scanState.running = true;
  scanState.error = null;
  scanState.progress = { current: 0, total: ALL_PAIRS.length, pair: null };

  if (asyncMode) {
    sendJson(res, 200, { started: true, pairs: ALL_PAIRS.length });
  }

  try {
    console.log('Fetching Forex Factory high-impact news...');
    const news = await fetchHighImpactNews(30);
    console.log(`Loaded ${news.length} high-impact news events`);

    const results = await runFilter(ALL_PAIRS, news, (pair, current, total) => {
      scanState.progress = { pair, current, total };
      process.stdout.write(`\rScanning ${current}/${total}: ${pair}    `);
    });

    console.log(`\nScan complete: ${results.length} confirmed setups`);
    scanState.results = results;
    scanState.lastRun = new Date().toISOString();
    scanState.running = false;
    scanState.progress = null;

    if (!asyncMode) {
      sendJson(res, 200, {
        lastRun: scanState.lastRun,
        results,
        message: results.length === 0 ? 'No confirmed breakout setups found' : undefined,
      });
    }
  } catch (err) {
    scanState.error = err.message;
    scanState.running = false;
    scanState.progress = null;
    console.error('Scan failed:', err);
    if (!asyncMode) sendJson(res, 500, { error: err.message });
  }
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];

  if (url === '/api/health') {
    return sendJson(res, 200, { ok: true, timestamp: new Date().toISOString() });
  }

  if (url === '/api/watchlist') {
    return sendJson(res, 200, { pairs: ALL_PAIRS, byCurrency: WATCHLIST_BY_CURRENCY });
  }

  if (url === '/api/status') {
    return sendJson(res, 200, {
      running: scanState.running,
      lastRun: scanState.lastRun,
      count: scanState.results.length,
      error: scanState.error,
      progress: scanState.progress,
    });
  }

  if (url === '/api/results') {
    return sendJson(res, 200, {
      lastRun: scanState.lastRun,
      results: scanState.results,
      message: scanState.results.length === 0 ? 'No confirmed breakout setups found' : undefined,
    });
  }

  if (url === '/api/scan') {
    if (req.method === 'POST') return handleScan(res, true);
    if (req.method === 'GET') return handleScan(res, false);
  }

  if (req.method === 'GET' && !url.startsWith('/api')) {
    return serveStatic(req, res);
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use.`);
    console.error('The app is likely already running → http://localhost:3000');
    console.error('Close the other terminal window, or kill the process:');
    console.error('  netstat -ano | findstr :3000');
    console.error('  taskkill /PID <pid> /F\n');
    process.exit(1);
  }
  console.error('Server error:', err.message);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`Forex Breakout Filter → http://localhost:${PORT}`);
});
