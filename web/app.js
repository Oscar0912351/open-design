const loginView = document.querySelector('#login-view');
const consoleShell = document.querySelector('#console-shell');
const loginMain = document.querySelector('#login-main');
const twofaForm = document.querySelector('#twofa-form');
const oauthMessage = document.querySelector('#oauth-message');
const referenceGrid = document.querySelector('#reference-grid');
const modal = document.querySelector('#reference-modal');
const modalContent = document.querySelector('#modal-content');

const PKCE_KEY = 'open-design.pkce';
const ACCESS_KEY = 'open-design.access-token';
const REFRESH_KEY = 'open-design.refresh-token';

const state = {
  accessToken: sessionStorage.getItem(ACCESS_KEY) || '',
  refreshToken: sessionStorage.getItem(REFRESH_KEY) || '',
  user: null,
  pending2FAToken: '',
  references: [],
  objectUrls: []
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkcePair() {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

async function beginPkce() {
  const pair = await createPkcePair();
  const oauthState = base64Url(crypto.getRandomValues(new Uint8Array(18)));
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier: pair.verifier, state: oauthState, ts: Date.now() }));
  return { ...pair, state: oauthState };
}

function takePkceSession() {
  try {
    const raw = sessionStorage.getItem(PKCE_KEY);
    sessionStorage.removeItem(PKCE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed.verifier || !parsed.state || Date.now() - parsed.ts > 15 * 60_000) return null;
    return { verifier: parsed.verifier, state: parsed.state };
  } catch {
    return null;
  }
}

function storeTokens(data) {
  if (!data.accessToken) return;
  state.accessToken = data.accessToken;
  sessionStorage.setItem(ACCESS_KEY, state.accessToken);
  if (data.refreshToken) {
    state.refreshToken = data.refreshToken;
    sessionStorage.setItem(REFRESH_KEY, state.refreshToken);
  }
}

function clearTokens() {
  state.accessToken = '';
  state.refreshToken = '';
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
}

async function rawJson(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || `${response.status} ${response.statusText}`);
  return data;
}

async function refreshSession() {
  if (!state.refreshToken) return false;
  try {
    const data = await rawJson('/api/auth/ossi/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: state.refreshToken })
    });
    storeTokens(data);
    return Boolean(state.accessToken);
  } catch {
    clearTokens();
    return false;
  }
}

async function api(path, options = {}, retry = true) {
  const response = await fetch(path, {
    ...options,
    headers: {
      authorization: `Bearer ${state.accessToken}`,
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  if (response.status === 401 && retry && await refreshSession()) return api(path, options, false);
  if (response.status === 401) throw new Error('unauthorized');
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `${response.status} ${response.statusText}`);
  }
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

function showLoginMessage(message = '') {
  oauthMessage.textContent = message;
  oauthMessage.hidden = !message;
}

async function startOAuth(provider) {
  showLoginMessage('Opening OSSI Central…');
  const [config, pair] = await Promise.all([rawJson('/api/auth/config'), beginPkce()]);
  const url = new URL(`${config.central_origin}/api/auth/oauth/${provider}`);
  url.searchParams.set('app', config.central_app_id);
  url.searchParams.set('client', 'web');
  url.searchParams.set('intent', 'login');
  url.searchParams.set('next', '/');
  url.searchParams.set('state', pair.state);
  url.searchParams.set('code_challenge', pair.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  window.location.assign(url.toString());
}

document.querySelectorAll('[data-provider]').forEach((button) => {
  button.addEventListener('click', () => startOAuth(button.dataset.provider).catch((error) => {
    showLoginMessage(error.message || 'Could not start OSSI Central sign-in.');
  }));
});

function showTwoFactor() {
  loginMain.hidden = true;
  twofaForm.hidden = false;
}

function hideTwoFactor() {
  loginMain.hidden = false;
  twofaForm.hidden = true;
}

async function completeLogin(data) {
  if (data.requires2FA && data.pending2FAToken) {
    state.pending2FAToken = data.pending2FAToken;
    window.history.replaceState({}, '', '/app');
    showTwoFactor();
    return;
  }
  if (!data.accessToken) throw new Error('OSSI Central did not return an access token.');
  storeTokens(data);
  window.history.replaceState({}, '', '/app');
  await boot();
}

twofaForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = document.querySelector('#twofa-error');
  error.textContent = '';
  try {
    const data = await rawJson('/api/auth/ossi/2fa', {
      method: 'POST',
      body: JSON.stringify({
        pending2FAToken: state.pending2FAToken,
        totpCode: document.querySelector('#twofa-code').value.trim()
      })
    });
    hideTwoFactor();
    await completeLogin(data);
  } catch (err) {
    error.textContent = err.message || 'Could not verify the code.';
  }
});

async function handleOAuthCallback() {
  loginMain.hidden = false;
  showLoginMessage('Completing OSSI Central sign-in…');
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const pkce = takePkceSession();
  if (!code || !pkce || params.get('state') !== pkce.state) {
    window.history.replaceState({}, '', '/app');
    showLoginMessage('The sign-in link expired or was already used. Try again.');
    return;
  }
  try {
    const config = await rawJson('/api/auth/config');
    const data = await rawJson('/api/auth/ossi/exchange', {
      method: 'POST',
      body: JSON.stringify({ code, code_verifier: pkce.verifier, client_id: config.central_client_id })
    });
    showLoginMessage('');
    await completeLogin(data);
  } catch (error) {
    window.history.replaceState({}, '', '/app');
    showLoginMessage(error.message || 'OSSI Central sign-in could not be completed.');
  }
}

async function boot() {
  if (!state.accessToken && state.refreshToken) await refreshSession();
  if (!state.accessToken) {
    setAuthenticated(false);
    return;
  }
  try {
    const session = await apiJson('/api/auth/session');
    if (session.kind !== 'central_user') throw new Error('central_login_required');
    state.user = session.user;
    document.querySelector('#sidebar-user').textContent = session.user.username || session.user.email || 'OSSI user';
    setAuthenticated(true);
    await loadConsole();
  } catch {
    clearTokens();
    setAuthenticated(false);
    showLoginMessage('Your OSSI account is not approved for Open Design, or the session expired.');
  }
}

document.querySelector('#logout-button').addEventListener('click', () => {
  clearTokens();
  window.location.href = '/app';
});

async function loadConsole() {
  await Promise.all([loadOverview(), loadReferences(), loadApiKeys(), loadRequests()]);
}

async function loadOverview() {
  const publicStats = await apiJson('/api/public-stats');
  document.querySelector('#console-stats').innerHTML = [
    [publicStats.approved_references, 'approved references'],
    [publicStats.assets, 'visual assets'],
    [publicStats.palettes, 'color palettes'],
    [publicStats.typography_sets, 'typography records']
  ].map(([value, label]) => `<article class="console-stat"><strong>${value}</strong><span>${label}</span></article>`).join('');
  const average = publicStats.average_quality ?? 0;
  document.querySelector('#average-quality').textContent = average ? `${average}/100` : '—';
  document.querySelector('#quality-ring-value').textContent = average || '—';
}

document.querySelectorAll('.copy').forEach((button) => {
  button.addEventListener('click', async () => navigator.clipboard.writeText(button.dataset.copy));
});

async function loadApiKeys() {
  const rows = await apiJson('/api/api-keys');
  document.querySelector('#keys-table').innerHTML = rows.map((key) => {
    const revoked = Boolean(key.revoked_at);
    return `<tr>
      <td>${escapeHtml(key.name)}</td>
      <td><code>${escapeHtml(key.prefix)}…</code></td>
      <td>${new Date(key.created_at).toLocaleDateString()}</td>
      <td>${key.last_used_at ? new Date(key.last_used_at).toLocaleString() : 'Never'}</td>
      <td><span class="${revoked ? 'status-error' : 'status-ok'}">${revoked ? 'Revoked' : 'Active'}</span></td>
      <td>${revoked ? '' : `<button class="text-button danger" type="button" data-revoke-key="${key.id}">Revoke</button>`}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6">No API keys yet.</td></tr>';
}

document.querySelector('#keys-table').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-revoke-key]');
  if (!button) return;
  if (!confirm('Revoke this API key? Agents using it will stop working.')) return;
  await api(`/api/api-keys/${button.dataset.revokeKey}`, { method: 'DELETE' });
  await loadApiKeys();
});

document.querySelector('#create-key-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = document.querySelector('#key-name');
  const data = await apiJson('/api/api-keys', {
    method: 'POST',
    body: JSON.stringify({ name: input.value.trim() })
  });
  input.value = '';
  document.querySelector('#created-key-panel').hidden = false;
  document.querySelector('#created-key-value').textContent = data.api_key;
  document.querySelector('#copy-created-key').onclick = () => navigator.clipboard.writeText(data.api_key);
  await loadApiKeys();
});

document.querySelector('#refresh-keys').addEventListener('click', () => loadApiKeys().catch(console.error));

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
      <p class="kicker">quality ${reference.quality_score ?? '—'}/100</p>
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
    <td>${escapeHtml(row.actor_type || 'unknown')}</td>
    <td>${escapeHtml(row.client_kind)}</td>
    <td>${escapeHtml(row.method)}</td>
    <td>${escapeHtml(row.path)}</td>
    <td class="${row.status_code < 400 ? 'status-ok' : 'status-error'}">${row.status_code}</td>
    <td>${row.duration_ms}ms</td>
  </tr>`).join('') || '<tr><td colspan="7">No requests recorded yet.</td></tr>';
}

document.querySelectorAll('.side-nav a').forEach((link) => {
  link.addEventListener('click', () => {
    document.querySelectorAll('.side-nav a').forEach((item) => item.classList.remove('active'));
    link.classList.add('active');
  });
});

if (window.location.pathname === '/oauth-callback') {
  handleOAuthCallback();
} else {
  boot();
}
