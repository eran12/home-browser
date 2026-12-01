const fs = require('fs');
const YAML = require('yaml');
const { findByImage, findByName, groupLabel, iconUrl } = require('./catalog');

const OTHER_GROUP = groupLabel('other');
const LINKS_GROUP = 'קישורים';

function prettify(name) {
  return name
    .replace(/[-_.]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function hostsFromRule(rule = '') {
  const hosts = [];
  const re = /Host\(\s*`([^`]+)`\s*\)/g;
  let m;
  while ((m = re.exec(rule))) hosts.push(m[1]);
  return hosts;
}

function portOf(url) {
  try {
    const u = new URL(url);
    return u.port ? Number(u.port) : u.protocol === 'https:' ? 443 : 80;
  } catch {
    return null;
  }
}

function hostOf(url) {
  try { return new URL(url).hostname; } catch { return null; }
}

function addLink(svc, url, kind) {
  if (!url || svc.links.some((l) => l.url === url)) return;
  svc.links.push({ url, kind });
}

// ── Docker ──────────────────────────────────────────────────────────────────

function fromContainer(c, ctx) {
  const labels = c.Labels || {};
  if (labels['homepage.hide'] === 'true') return null;

  const rawName = (c.Names?.[0] || c.Id.slice(0, 12)).replace(/^\//, '');
  const known = findByImage(c.Image);
  // Use the catalog name only when the container is clearly that app
  // (e.g. "ollama-pull" shares the ollama image but is not Ollama itself).
  const knownFits = known && [squash(known.match), squash(known.name)].some((k) => k === squash(rawName) || k.includes(squash(rawName)));

  const svc = {
    key: `docker:${rawName}`,
    source: 'docker',
    containerName: rawName,
    name: labels['homepage.name'] || (knownFits ? known.name : prettify(rawName)),
    description: labels['homepage.description'] || (knownFits ? known.description : null) || null,
    group: labels['homepage.group'] || (known ? groupLabel(known.group) : OTHER_GROUP),
    icon: iconUrl(labels['homepage.icon'] || known?.icon) || null,
    image: c.Image,
    state: c.State, // running | exited | restarting | paused | created
    status: c.Status,
    links: [],
    probe: null,
    background: false,
    _ports: new Set(),
  };

  // 1. Traefik labels → public domain
  for (const [k, v] of Object.entries(labels)) {
    if (/^traefik\.http\.routers\.[^.]+\.rule$/.test(k) && labels['traefik.enable'] !== 'false') {
      hostsFromRule(v).forEach((h) => addLink(svc, `https://${h}`, 'domain'));
    }
  }

  // 2. Explicit homepage.url label
  if (labels['homepage.url']) {
    const u = labels['homepage.url'];
    addLink(svc, u, /^\d+\.\d+\.\d+\.\d+$/.test(hostOf(u)) || hostOf(u) === ctx.serverHost ? 'lan' : 'domain');
    const p = portOf(u);
    if (p) svc._ports.add(p);
  }

  // 3. Published ports reachable from the LAN (skip 127.0.0.1-only bindings)
  const preferred = Number(labels['homepage.port']) || known?.port;
  const published = (c.Ports || [])
    .filter((p) => p.PublicPort && p.Type === 'tcp' && !['127.0.0.1', '::1'].includes(p.IP))
    .map((p) => p.PublicPort)
    .filter((v, i, a) => a.indexOf(v) === i)
    .sort((a, b) => (b === preferred) - (a === preferred) || a - b);
  published.forEach((p) => svc._ports.add(p));
  if (labels['homepage.port']) {
    addLink(svc, `http://${ctx.serverHost}:${labels['homepage.port']}`, 'lan');
  } else {
    const shown = preferred && published.includes(preferred) ? [preferred] : published.slice(0, 2);
    shown.forEach((p) => addLink(svc, `${/443$/.test(String(p)) ? 'https' : 'http'}://${ctx.serverHost}:${p}`, 'lan'));
  }

  // 4. Host networking: no port info from Docker, fall back to the catalog
  if (c.HostConfig?.NetworkMode === 'host' && preferred) {
    svc._ports.add(preferred);
    if (!svc.links.some((l) => l.kind === 'lan')) addLink(svc, `http://${ctx.serverHost}:${preferred}`, 'lan');
  }

  // Health probe target: LAN address first, else the container on the shared network
  const lan = svc.links.find((l) => l.kind === 'lan');
  if (lan) {
    svc.probe = lan.url;
  } else {
    const lbPort = Object.entries(labels).find(([k]) => /^traefik\.http\.services\.[^.]+\.loadbalancer\.server\.port$/.test(k))?.[1];
    const nets = c.NetworkSettings?.Networks || {};
    const net = nets[labels['traefik.docker.network'] || ctx.probeNetwork] || null;
    if (lbPort && net?.IPAddress) svc.probe = `http://${net.IPAddress}:${lbPort}`;
  }

  const hasDomain = svc.links.some((l) => l.kind === 'domain');
  svc.background = svc.links.length === 0 || (!!known?.background && !hasDomain && !labels['homepage.url']);
  return svc;
}

// ── Traefik file provider (dynamic.yml) ─────────────────────────────────────

function readTraefikFile(file) {
  if (!file) return null;
  try {
    return YAML.parse(fs.readFileSync(file, 'utf8')) || null;
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`Traefik file ${file}: ${err.message}`);
    return null;
  }
}

function mergeTraefikFile(services, cfg, ctx) {
  const routers = cfg?.http?.routers || {};
  const svcDefs = cfg?.http?.services || {};

  // Group routers by the backend service they point at
  const byBackend = new Map();
  for (const [rname, r] of Object.entries(routers)) {
    if (!r?.service || String(r.service).includes('@')) continue;
    const entry = byBackend.get(r.service) || { routers: [], hosts: [] };
    entry.routers.push(rname);
    entry.hosts.push(...hostsFromRule(r.rule));
    byBackend.set(r.service, entry);
  }

  for (const [backend, { routers: rnames, hosts }] of byBackend) {
    const target = svcDefs[backend]?.loadBalancer?.servers?.[0]?.url || null;
    const tPort = target ? portOf(target) : null;
    const tHost = target ? hostOf(target) : null;
    const local = tHost && [ctx.serverHost, 'localhost', '127.0.0.1', 'host.docker.internal'].includes(tHost);
    const base = backend.replace(/-(service|svc)$/, '');

    // Same app already found in Docker? Attach the domain to it.
    let match =
      (local && tPort && services.find((s) => s.source === 'docker' && s._ports.has(tPort))) ||
      services.find((s) => s.source === 'docker' && tHost && squash(s.containerName) === squash(tHost)) ||
      services.find((s) => s.source === 'docker' && (squash(s.containerName) === squash(base) || (findByName(base) && findByImage(s.image) === findByName(base))));

    if (match) {
      hosts.forEach((h) => addLink(match, `https://${h}`, 'domain'));
      if (match.background && match.links.length) match.background = false;
      continue;
    }

    const known = findByName(base) || rnames.map((r) => findByName(r.replace(/-(web|router)$/, ''))).find(Boolean);
    const svc = {
      key: `traefik:${backend}`,
      source: 'traefik',
      name: known?.name || prettify(base),
      description: known?.description || null,
      group: known ? groupLabel(known.group) : OTHER_GROUP,
      icon: iconUrl(known?.icon) || null,
      state: 'external',
      links: [],
      probe: local ? target : null,
      background: false,
      _ports: new Set(tPort ? [tPort] : []),
    };
    hosts.forEach((h) => addLink(svc, `https://${h}`, 'domain'));
    if (local && target) addLink(svc, target.replace(/\/$/, ''), 'lan');
    if (svc.links.length) services.push(svc);
  }
}

// ── Custom links ────────────────────────────────────────────────────────────

function mergeCustomLinks(services, links) {
  const known = new Set(services.flatMap((s) => s.links.map((l) => l.url.replace(/\/$/, ''))));
  for (const l of links) {
    const url = String(l.url || '').replace(/\/$/, '');
    if (!url) continue;
    // Already discovered automatically — keep the richer, discovered entry.
    if (known.has(url) && !l.force) continue;
    const k = findByName(l.name);
    services.push({
      key: `link:${l.id}`,
      source: 'custom',
      linkId: l.id,
      name: l.name,
      description: l.description || k?.description || null,
      group: l.group || LINKS_GROUP,
      icon: iconUrl(l.icon || k?.icon) || null,
      state: 'external',
      links: [{ url, kind: /^https:\/\//.test(url) ? 'domain' : 'lan' }],
      probe: url,
      background: false,
      _ports: new Set(),
    });
  }
}

// ── Overrides (edits made in the UI) ────────────────────────────────────────

function applyOverrides(services, overrides) {
  for (const s of services) {
    const o = overrides[s.key];
    if (!o) continue;
    if (o.name) s.name = o.name;
    if (o.group) s.group = o.group;
    if (o.description !== undefined) s.description = o.description || null;
    if (o.icon) s.icon = iconUrl(o.icon);
    if (o.url) {
      s.links = [{ url: o.url, kind: 'custom' }, ...s.links.filter((l) => l.url !== o.url)];
      s.background = false;
    }
    if (o.hidden !== undefined) s.hidden = !!o.hidden;
    s.edited = true;
  }
}

async function discover({ docker, ctx, links, overrides }) {
  const services = [];
  let dockerError = null;

  try {
    const containers = await docker.listContainers({ all: true });
    for (const c of containers) {
      const s = fromContainer(c, ctx);
      if (s) services.push(s);
    }
  } catch (err) {
    dockerError = err.message;
  }

  mergeTraefikFile(services, readTraefikFile(ctx.traefikFile), ctx);
  mergeCustomLinks(services, links);
  applyOverrides(services, overrides);

  for (const s of services) {
    // Prefer a domain (works with HTTPS, nicer to remember) as the main link
    s.links.sort((a, b) => rank(a.kind) - rank(b.kind));
    s.url = s.links[0]?.url || null;
    delete s._ports;
  }

  services.sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return { services, dockerError };
}

function rank(kind) {
  return { custom: 0, domain: 1, lan: 2 }[kind] ?? 3;
}

module.exports = { discover, hostsFromRule };
