const express = require('express');
const Docker = require('dockerode');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { discover } = require('./discovery');

// ── Config ──────────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = process.env.DATA_DIR || '/data';
const LINKS_FILE = path.join(DATA_DIR, 'links.json');
const OVERRIDES_FILE = path.join(DATA_DIR, 'overrides.json');
const REFRESH_MS = parseInt(process.env.REFRESH_INTERVAL || '30', 10) * 1000;
const HEALTH_MS = parseInt(process.env.HEALTH_INTERVAL || '60', 10) * 1000;

const ctx = {
  serverHost: process.env.SERVER_HOST || 'localhost',
  traefikFile: process.env.TRAEFIK_DYNAMIC_FILE || '/traefik/dynamic.yml',
  probeNetwork: process.env.PROBE_NETWORK || 'proxy_net',
};

const docker = new Docker({ socketPath: process.env.DOCKER_SOCKET || '/var/run/docker.sock' });

// ── JSON storage ────────────────────────────────────────────────────────────

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, value) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}
const readLinks = () => readJson(LINKS_FILE, []);
const readOverrides = () => readJson(OVERRIDES_FILE, {});

// ── State + live updates ────────────────────────────────────────────────────

let state = { services: [], dockerError: null, updatedAt: null };
let lastHash = '';
const health = new Map(); // key → { status, ms, checkedAt }
const clients = new Set();

function snapshot() {
  return {
    serverHost: ctx.serverHost,
    updatedAt: state.updatedAt,
    dockerError: state.dockerError,
    services: state.services.map(({ probe, ...s }) => ({
      ...s,
      health: s.state !== 'external' && s.state !== 'running' ? { status: 'down' } : health.get(s.key) || { status: 'unknown' },
    })),
  };
}

function broadcast() {
  const snap = snapshot();
  // Hash without timestamps so we only push real changes
  const hash = crypto.createHash('sha1')
    .update(JSON.stringify({ ...snap, updatedAt: 0, services: snap.services.map((s) => ({ ...s, status: undefined, health: { status: s.health.status } })) }))
    .digest('hex');
  if (hash === lastHash) return;
  lastHash = hash;
  const msg = `event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`;
  for (const res of clients) res.write(msg);
}

let refreshing = null;
async function refresh(reason) {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const { services, dockerError } = await discover({ docker, ctx, links: readLinks(), overrides: readOverrides() });
    const before = new Set(state.services.map((s) => s.key));
    const added = services.filter((s) => !before.has(s.key));
    if (state.updatedAt && added.length) console.log(`[${reason}] new: ${added.map((s) => s.name).join(', ')}`);
    state = { services, dockerError, updatedAt: new Date().toISOString() };
    if (added.length) checkHealth(added);
    broadcast();
  })().catch((err) => console.error('refresh failed:', err.message))
    .finally(() => { refreshing = null; });
  return refreshing;
}

let debounceTimer = null;
function scheduleRefresh(reason, delay = 1500) {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => refresh(reason), delay);
}

// Docker events: react within seconds when a container is added, removed, started or stopped
const WATCHED = new Set(['create', 'start', 'stop', 'die', 'destroy', 'rename', 'pause', 'unpause', 'update']);
function watchDocker() {
  docker.getEvents({ filters: { type: ['container'] } }, (err, stream) => {
    if (err) {
      console.warn('docker events unavailable:', err.message);
      return setTimeout(watchDocker, 10000);
    }
    let buf = '';
    stream.on('data', (chunk) => {
      buf += chunk.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        try {
          const ev = JSON.parse(line);
          if (WATCHED.has(ev.Action)) scheduleRefresh(`docker ${ev.Action}`);
        } catch { /* partial line */ }
      }
    });
    const restart = () => setTimeout(watchDocker, 5000);
    stream.on('end', restart);
    stream.on('error', restart);
  });
}

// Files: Traefik routes and our own JSON (polling works on bind mounts)
function watchFiles() {
  for (const file of [ctx.traefikFile, LINKS_FILE, OVERRIDES_FILE]) {
    fs.watchFile(file, { interval: 5000 }, () => scheduleRefresh(`file ${path.basename(file)}`, 500));
  }
}

// ── Health checks ───────────────────────────────────────────────────────────

async function probe(url) {
  const started = Date.now();
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(4000) });
    res.body?.cancel().catch(() => {});
    // Any HTTP answer (even 401/404) means the service is listening
    return { status: res.status < 500 ? 'up' : 'degraded', code: res.status, ms: Date.now() - started };
  } catch {
    return { status: 'down', ms: Date.now() - started };
  }
}

async function checkHealth(list = state.services) {
  const targets = list.filter((s) => s.probe && (s.state === 'running' || s.state === 'external'));
  await Promise.all(targets.map(async (s) => {
    health.set(s.key, { ...(await probe(s.probe)), checkedAt: new Date().toISOString() });
  }));
  broadcast();
}

// ── HTTP ────────────────────────────────────────────────────────────────────

const app = express();
app.use(express.json());

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir, { index: 'index.html', maxAge: '1h', setHeaders: (res, p) => {
  if (p.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
} }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/services', async (_req, res) => {
  if (!state.updatedAt) await refresh('first request');
  res.json(snapshot());
});

app.post('/api/refresh', async (_req, res) => {
  await refresh('manual');
  checkHealth();
  res.json(snapshot());
});

// Server-Sent Events: the page gets a fresh snapshot whenever something changes
app.get('/api/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot())}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});

// Custom links
const pickLink = ({ name, url, icon, description, group }) => ({
  ...(name !== undefined && { name: String(name).trim() }),
  ...(url !== undefined && { url: String(url).trim() }),
  ...(icon !== undefined && { icon: icon || null }),
  ...(description !== undefined && { description: description || null }),
  ...(group !== undefined && { group: group || null }),
});

app.get('/api/links', (_req, res) => res.json(readLinks()));

app.post('/api/links', async (req, res) => {
  const data = pickLink(req.body || {});
  if (!data.name || !data.url) return res.status(400).json({ error: 'שם וכתובת הם שדות חובה' });
  if (!/^https?:\/\//.test(data.url)) data.url = `http://${data.url}`;
  const link = { id: crypto.randomUUID().slice(0, 12), ...data, force: true };
  writeJson(LINKS_FILE, [...readLinks(), link]);
  await refresh('link added');
  res.status(201).json(link);
});

app.put('/api/links/:id', async (req, res) => {
  const links = readLinks();
  const idx = links.findIndex((l) => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'הקישור לא נמצא' });
  links[idx] = { ...links[idx], ...pickLink(req.body || {}) };
  writeJson(LINKS_FILE, links);
  await refresh('link edited');
  res.json(links[idx]);
});

app.delete('/api/links/:id', async (req, res) => {
  const links = readLinks();
  const next = links.filter((l) => l.id !== req.params.id);
  if (next.length === links.length) return res.status(404).json({ error: 'הקישור לא נמצא' });
  writeJson(LINKS_FILE, next);
  await refresh('link deleted');
  res.json({ ok: true });
});

// Overrides for discovered services (rename, regroup, hide, change link)
app.put('/api/overrides/:key', async (req, res) => {
  const { name, group, description, icon, url, hidden } = req.body || {};
  const all = readOverrides();
  const o = { ...all[req.params.key] };
  for (const [k, v] of Object.entries({ name, group, description, icon, url })) {
    if (v === undefined) continue;
    if (v) o[k] = String(v).trim(); else delete o[k];
  }
  if (hidden !== undefined) o.hidden = !!hidden;
  all[req.params.key] = o;
  writeJson(OVERRIDES_FILE, all);
  await refresh('override');
  res.json(o);
});

app.delete('/api/overrides/:key', async (req, res) => {
  const all = readOverrides();
  delete all[req.params.key];
  writeJson(OVERRIDES_FILE, all);
  await refresh('override reset');
  res.json({ ok: true });
});

app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));

app.listen(PORT, async () => {
  console.log(`Home Browser on :${PORT} — links use ${ctx.serverHost}, traefik file ${ctx.traefikFile}`);
  await refresh('startup');
  checkHealth();
  watchDocker();
  watchFiles();
  setInterval(() => refresh('interval'), REFRESH_MS);
  setInterval(() => checkHealth(), HEALTH_MS);
});
