export function displayHost(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    return u.host + (u.pathname !== '/' ? u.pathname : '');
  } catch {
    return url;
  }
}

const norm = (s) => String(s || '').toLowerCase();

export function matches(service, query) {
  const q = norm(query).trim();
  if (!q) return true;
  const hay = [service.name, service.description, service.group, service.containerName, service.image, ...(service.links || []).map((l) => l.url)]
    .map(norm)
    .join(' ');
  return q.split(/\s+/).every((part) => hay.includes(part));
}

const USAGE_KEY = 'home-browser:usage';

export function readUsage() {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY)) || {};
  } catch {
    return {};
  }
}

export function recordUsage(key) {
  const usage = readUsage();
  usage[key] = (usage[key] || 0) + 1;
  try { localStorage.setItem(USAGE_KEY, JSON.stringify(usage)); } catch { /* private mode */ }
  return usage;
}

export async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}
