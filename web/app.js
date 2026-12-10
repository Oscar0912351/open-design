const loginView = document.querySelector('#login-view');
const consoleShell = document.querySelector('#console-shell');
const loginForm = document.querySelector('#login-form');
const loginError = document.querySelector('#login-error');
const keyInput = document.querySelector('#api-key-input');
const referenceGrid = document.querySelector('#reference-grid');
const modal = document.querySelector('#reference-modal');
const modalContent = document.querySelector('#modal-content');

const state = {
  key: localStorage.getItem('open-design-api-key') || '',
  serverKey: '',
  references: [],
  objectUrls: []
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      authorization: `Bearer ${state.key}`,
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  if (response.status === 401) throw new Error('unauthorized');
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response;
}

async function apiJson(path, options = {}) {
  return (await api(path, options)).json();
}

function objectUrlFor(blob) {
  const url = URL.createObjectURL(blob);
  state.objectUrls.push(url);
  return url;
}

async function authorizedImage(path) {
  const response = await api(path);
  return objectUrlFor(await response.blob());
}

function revokeObjectUrls() {
  state.objectUrls.forEach((url) => URL.revokeObjectURL(url));
  state.objectUrls = [];
}

function setAuthenticated(authenticated) {
  loginView.hidden = authenticated;
  consoleShell.hidden = !authenticated;
}

async function boot() {
  if (!state.key) return;
  try {
    await apiJson('/api/stats');
    setAuthenticated(true);
    await loadConsole();
  } catch {
    localStorage.removeItem('open-design-api-key');
    state.key = '';
    setAuthenticated(false);
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.textContent = '';
  state.key = keyInput.value.trim();
  try {
    await apiJson('/api/stats');
    localStorage.setItem('open-design-api-key', state.key);
    setAuthenticated(true);
    await loadConsole();
  } catch {
    loginError.textContent = 'Could not connect. Check the API key and try again.';
  }
});

document.querySelector('#logout-button').addEventListener('click', () => {
  localStorage.removeItem('open-design-api-key');
  window.location.reload();
});

async function loadConsole() {
  await Promise.all([loadOverview(), loadReferences(), loadRequests()]);
}

async function loadOverview() {
  const [publicStats, credentials] = await Promise.all([
    apiJson('/api/public-stats'),
    apiJson('/api/console-credentials')
  ]);
  state.serverKey = credentials.api_key;
  document.querySelector('#console-stats').innerHTML = [
    [publicStats.approved_references, 'approved references'],
    [publicStats.assets, 'visual assets'],
    [publicStats.palettes, 'color palettes'],
    [publicStats.typography_sets, 'typography records']
  ].map(([value, label]) => `<article class="console-stat"><strong>${value}</strong><span>${label}</span></article>`).join('');
  const average = publicStats.average_quality ?? 0;
  document.querySelector('#average-quality').textContent = average ? `${average}/100` : '—';
  document.querySelector('#quality-ring-value').textContent = average || '—';
  document.querySelector('.quality-ring')?.style.setProperty('--score', average || 0);
}

document.querySelector('#reveal-key').addEventListener('click', (event) => {
  const target = document.querySelector('#api-key-value');
  const revealed = target.textContent === state.serverKey;
  target.textContent = revealed ? '••••••••••••••••' : state.serverKey;
  event.currentTarget.textContent = revealed ? 'Reveal' : 'Hide';
});

document.querySelector('#copy-key').addEventListener('click', async () => {
  await navigator.clipboard.writeText(state.serverKey || state.key);
});

document.querySelectorAll('.copy').forEach((button) => {
  button.addEventListener('click', async () => navigator.clipboard.writeText(button.dataset.copy));
});

function paletteColors(reference) {
  return reference.color_palettes?.[0]?.colors?.map((color) => color.hex).filter(Boolean) ?? [];
}

function typographyLabel(reference) {
  const type = reference.typography_sets?.[0];
  return [type?.display_font, type?.body_font].filter(Boolean).filter((value, index, array) => array.indexOf(value) === index).join(' / ');
}

async function loadReferences(query = '') {
  revokeObjectUrls();
  referenceGrid.innerHTML = '<div class="muted-pill">Loading references…</div>';
  const params = new URLSearchParams({ limit: '20' });
  if (query) params.set('query', query);
  const references = await apiJson(`/api/references?${params}`);
  state.references = references;
  document.querySelector('#library-count').textContent = `${references.length} shown`;

  referenceGrid.innerHTML = references.map((reference, index) => {
    const colors = paletteColors(reference);
    const asset = reference.assets?.find((item) => item.asset_type === 'thumbnail') ?? reference.assets?.[0];
    const tags = reference.tags?.slice(0, 4) ?? [];
    return `<article class="reference-card-ui" data-index="${index}">
      ${asset ? `<img class="reference-thumb" data-asset="${escapeHtml(asset.url)}" alt="${escapeHtml(reference.title)} visual reference">` : ''}
      <div class="reference-body">
        <div class="reference-topline"><h3 class="reference-title">${escapeHtml(reference.title)}</h3><span class="score-pill">${reference.quality_score ?? '—'}</span></div>
        <p class="reference-description">${escapeHtml(reference.description)}</p>
        <div class="swatches">${colors.slice(0, 6).map((hex) => `<i style="--c:${escapeHtml(hex)}" title="${escapeHtml(hex)}"></i>`).join('')}</div>
        <div class="reference-meta">
          <span>${escapeHtml(typographyLabel(reference) || 'typography recorded')}</span>
          ${tags.map((tag) => `<span>${escapeHtml(tag.name)}</span>`).join('')}
        </div>
        <div class="reference-actions">
          <a href="${escapeHtml(reference.source_url)}" target="_blank" rel="noreferrer">Source ↗</a>
          <button type="button" data-open-reference="${index}">Inspect reference</button>
        </div>
      </div>
    </article>`;
  }).join('') || '<div class="muted-pill">No references found.</div>';

  await Promise.all([...referenceGrid.querySelectorAll('img[data-asset]')].map(async (image) => {
    try {
      image.src = await authorizedImage(image.dataset.asset);
    } catch {
      image.alt = 'Asset unavailable';
    }
  }));
}

referenceGrid.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-open-reference]');
  if (!button) return;
  const reference = state.references[Number(button.dataset.openReference)];
  if (!reference) return;
  await openReferenceModal(reference);
});

async function openReferenceModal(reference) {
  const colors = paletteColors(reference);
  const type = reference.typography_sets?.[0];
  const asset = reference.assets?.find((item) => item.asset_type === 'screenshot') ?? reference.assets?.[0];
  const why = escapeHtml(reference.why_it_works || 'No analysis recorded yet.');
  modalContent.innerHTML = `<div class="modal-grid">
    <div class="modal-media">${asset ? `<img id="modal-image" alt="${escapeHtml(reference.title)} full reference">` : ''}</div>
    <div class="modal-copy">
      <div class="eyebrow">quality ${reference.quality_score ?? '—'}/100</div>
      <h2>${escapeHtml(reference.title)}</h2>
      <a class="source-link" href="${escapeHtml(reference.source_url)}" target="_blank" rel="noreferrer">${escapeHtml(reference.source_url)} ↗</a>
      <h4>Palette</h4>
      <div class="modal-palette">${colors.slice(0, 7).map((hex) => `<i style="--c:${escapeHtml(hex)}" title="${escapeHtml(hex)}"></i>`).join('')}</div>
      <h4>Typography</h4>
      <div class="type-specimen"><b>${escapeHtml(type?.display_font || 'Unknown display')}</b><span>display${type?.body_font ? ` · body: ${escapeHtml(type.body_font)}` : ''}</span></div>
      <h4>Why it works</h4>
      <div class="why-text">${why}</div>
      <h4>Patterns</h4>
      <div class="tool-list">${(reference.patterns || []).map((pattern) => `<span>${escapeHtml(pattern.name)}</span>`).join('')}</div>
    </div>
  </div>`;
  if (!modal.open) modal.showModal();
  const image = modalContent.querySelector('#modal-image');
  if (image && asset) {
    try { image.src = await authorizedImage(asset.url); } catch { image.alt = 'Asset unavailable'; }
  }
}

document.querySelector('#close-modal').addEventListener('click', () => modal.close());
modal.addEventListener('click', (event) => {
  if (event.target === modal) modal.close();
});

let searchTimer;
document.querySelector('#library-search').addEventListener('input', (event) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadReferences(event.target.value.trim()).catch(console.error), 240);
});

document.querySelector('#refresh-button').addEventListener('click', () => loadConsole().catch(console.error));
document.querySelector('#refresh-requests').addEventListener('click', () => loadRequests().catch(console.error));

async function loadRequests() {
  const [stats, rows] = await Promise.all([
    apiJson('/api/stats'),
    apiJson('/api/requests?limit=80')
  ]);
  document.querySelector('#request-stats').innerHTML = [
    [stats.requests_24h, 'requests / 24h'],
    [stats.avg_ms_24h === null || stats.avg_ms_24h === undefined ? '—' : `${stats.avg_ms_24h}ms`, 'average latency'],
    [stats.p95_ms_24h === null || stats.p95_ms_24h === undefined ? '—' : `${stats.p95_ms_24h}ms`, 'p95 latency']
  ].map(([value, label]) => `<article class="console-stat"><strong>${value}</strong><span>${label}</span></article>`).join('');
  document.querySelector('#requests-table').innerHTML = rows.map((row) => `<tr>
    <td>${new Date(row.created_at).toLocaleString()}</td>
    <td>${escapeHtml(row.client_kind)}</td>
    <td>${escapeHtml(row.method)}</td>
    <td>${escapeHtml(row.path)}</td>
    <td class="${row.status_code < 400 ? 'status-ok' : 'status-error'}">${row.status_code}</td>
    <td>${row.duration_ms}ms</td>
  </tr>`).join('') || '<tr><td colspan="6">No requests recorded yet.</td></tr>';
}

document.querySelectorAll('.side-nav a').forEach((link) => {
  link.addEventListener('click', () => {
    document.querySelectorAll('.side-nav a').forEach((item) => item.classList.remove('active'));
    link.classList.add('active');
  });
});

boot();
