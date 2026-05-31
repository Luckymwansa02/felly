const scanBtn = document.getElementById('scanBtn');
const statusText = document.getElementById('statusText');
const lastRunEl = document.getElementById('lastRun');
const resultsEl = document.getElementById('results');

function formatPrice(n) {
  if (n == null) return '—';
  const decimals = n > 50 ? 3 : n > 5 ? 4 : 5;
  return n.toFixed(decimals);
}

function formatTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderCard(setup) {
  const isPdh = setup.direction === 'PDH';
  return `
    <article class="card">
      <div class="card-header">
        <span class="pair-name">${setup.pair}</span>
        <div style="display:flex;gap:8px;align-items:center">
          <span class="score-pill">★ ${setup.score}</span>
          <span class="badge ${isPdh ? 'pdh' : 'pdl'}">${setup.direction}</span>
        </div>
      </div>
      <div class="card-label">${setup.label}</div>
      <div class="metrics">
        <div class="metric">
          <div class="metric-label">PDH</div>
          <div class="metric-value">${formatPrice(setup.pdh)}</div>
        </div>
        <div class="metric">
          <div class="metric-label">PDL</div>
          <div class="metric-value">${formatPrice(setup.pdl)}</div>
        </div>
        <div class="metric">
          <div class="metric-label">H1 Close</div>
          <div class="metric-value">${formatPrice(setup.h1Close)}</div>
        </div>
        <div class="metric">
          <div class="metric-label">Break Time</div>
          <div class="metric-value" style="font-size:0.78rem">${formatTime(setup.h1Time)}</div>
        </div>
      </div>
      <div class="metric" style="margin-bottom:14px">
        <div class="metric-label">Volume Cluster</div>
        <div class="metric-value" style="font-size:0.82rem;font-weight:400">${setup.volume.detail}</div>
      </div>
      <div class="news-section">
        <div class="news-title">Supporting High-Impact News (Forex Factory)</div>
        ${setup.news.map((n) => `
          <div class="news-item">
            <span class="news-currency">${n.currency}</span>
            <span>${n.title}</span>
          </div>
        `).join('')}
      </div>
    </article>
  `;
}

function renderResults(data) {
  if (!data.results || data.results.length === 0) {
    resultsEl.innerHTML = `
      <div class="no-results">
        <h2>No confirmed breakout setups found</h2>
        <p class="muted small" style="margin-top:8px">All watchlist pairs filtered out — no H1-confirmed PDH/PDL breaks with volume + news support.</p>
      </div>
    `;
    return;
  }

  resultsEl.innerHTML = data.results.map(renderCard).join('');
}

function setLoading(loading) {
  scanBtn.disabled = loading;
  scanBtn.classList.toggle('loading', loading);
  scanBtn.querySelector('.btn-icon').textContent = loading ? '⟳' : '⟳';
  scanBtn.lastChild.textContent = loading ? ' Scanning…' : ' Run Filter';
}

async function pollStatus() {
  const res = await fetch('/api/status');
  const data = await res.json();

  if (data.running) {
    const prog = data.progress;
    const progText = prog ? ` (${prog.current}/${prog.total}: ${prog.pair})` : '';
    statusText.textContent = `Scanning watchlist${progText}…`;
    setTimeout(pollStatus, 2000);
    return;
  }

  setLoading(false);

  if (data.error) {
    statusText.textContent = `Error: ${data.error}`;
    return;
  }

  const resultsRes = await fetch('/api/results');
  const resultsData = await resultsRes.json();

  const count = resultsData.results.length;
  statusText.textContent = count
    ? `${count} confirmed breakout${count > 1 ? 's' : ''} found`
    : 'No confirmed breakout setups found';

  if (resultsData.lastRun) {
    lastRunEl.textContent = `Last scan: ${formatTime(resultsData.lastRun)}`;
  }

  renderResults(resultsData);
}

async function runScan() {
  setLoading(true);
  statusText.textContent = 'Starting scan — loading Forex Factory news…';
  resultsEl.innerHTML = '';

  try {
    const res = await fetch('/api/scan', { method: 'POST' });
    const data = await res.json();

    if (res.status === 409) {
      pollStatus();
      return;
    }

    if (!res.ok) throw new Error(data.error || 'Scan failed');

    pollStatus();
  } catch (err) {
    setLoading(false);
    statusText.textContent = `Error: ${err.message}`;
  }
}

scanBtn.addEventListener('click', runScan);

fetch('/api/watchlist')
  .then((r) => r.json())
  .then((d) => {
    document.getElementById('pairCount').textContent = `${d.pairs.length} pairs in watchlist`;
  });

fetch('/api/results')
  .then((r) => r.json())
  .then((data) => {
    if (data.lastRun) {
      lastRunEl.textContent = `Last scan: ${formatTime(data.lastRun)}`;
      if (data.results.length) {
        statusText.textContent = `${data.results.length} confirmed breakout(s) from last scan`;
        renderResults(data);
      }
    }
  });
