// Known images → friendly defaults. Matched by substring against the image name.
// `port` is the web port used when the container runs with network_mode: host.
// `background: true` marks services without a UI (databases, brokers, helpers).
// Icons come from https://github.com/homarr-labs/dashboard-icons (slug = file name).

const GROUPS = {
  home: 'בית חכם',
  media: 'מדיה',
  ai: 'בינה מלאכותית',
  files: 'קבצים ומסמכים',
  automation: 'אוטומציה',
  infra: 'ניהול השרת',
  monitoring: 'ניטור',
  finance: 'כספים',
  other: 'שונות',
};

const CATALOG = [
  { match: 'home-assistant', name: 'Home Assistant', group: 'home', icon: 'home-assistant-alt', port: 8123, description: 'שליטה בבית החכם' },
  { match: 'esphome', name: 'ESPHome', group: 'home', icon: 'esphome', port: 6052, description: 'ניהול התקני ESP' },
  { match: 'zigbee2mqtt', name: 'Zigbee2MQTT', group: 'home', icon: 'zigbee2mqtt', port: 8080, description: 'גשר לרכיבי Zigbee', aliases: ['z2m'] },
  { match: 'music-assistant', name: 'Music Assistant', group: 'media', icon: 'music-assistant', port: 8095, description: 'מוזיקה בכל הבית' },
  { match: 'mosquitto', name: 'Mosquitto', group: 'home', icon: 'mosquitto', background: true },
  { match: 'ha-puppet', name: 'HA Puppet', group: 'home', icon: 'home-assistant-alt', background: true },
  { match: 'uptime-kuma', name: 'Uptime Kuma', group: 'monitoring', icon: 'uptime-kuma', port: 3001, description: 'זמינות השירותים', aliases: ['uptime'] },
  { match: 'portainer', name: 'Portainer', group: 'infra', icon: 'portainer', port: 9000, description: 'ניהול קונטיינרים' },
  { match: 'traefik', name: 'Traefik', group: 'infra', icon: 'traefik', background: true },
  { match: 'tugtainer', name: 'Tugtainer', group: 'infra', icon: 'docker', description: 'עדכוני קונטיינרים' },
  { match: 'watchtower', name: 'Watchtower', group: 'infra', icon: 'watchtower', background: true },
  { match: 'socket-proxy', name: 'Socket Proxy', group: 'infra', icon: 'docker', background: true },
  { match: 'nextcloud', name: 'Nextcloud', group: 'files', icon: 'nextcloud', description: 'קבצים, תמונות ויומן' },
  { match: 'stirling', name: 'Stirling PDF', group: 'files', icon: 'stirling-pdf', description: 'עריכת קבצי PDF', aliases: ['pdf'] },
  { match: 'open-webui', name: 'Open WebUI', group: 'ai', icon: 'open-webui', description: 'צ׳אט עם מודלים מקומיים', aliases: ['ai', 'openwebui'] },
  { match: 'ollama', name: 'Ollama', group: 'ai', icon: 'ollama', background: true },
  { match: 'n8n', name: 'n8n', group: 'automation', icon: 'n8n', description: 'תהליכים אוטומטיים' },
  { match: 'waha', name: 'WAHA', group: 'automation', icon: 'whatsapp', description: 'WhatsApp API' },
  { match: 'finance-project', name: 'Finance', group: 'finance', icon: 'firefly-iii', description: 'ניהול הכספים' },
  { match: 'tickervault', name: 'TickerVault', group: 'finance', description: 'מעקב מניות', aliases: ['ticker'] },
  { match: 'home-browser', name: 'Home Browser', group: 'infra', icon: 'homarr', background: true },
  { match: 'nginx', name: 'Nginx', group: 'infra', icon: 'nginx' },
  { match: 'openmediavault', name: 'OpenMediaVault', group: 'infra', icon: 'openmediavault', aliases: ['omv'] },
  { match: 'casaos', name: 'CasaOS', group: 'infra', icon: 'casaos', aliases: ['casa'] },
  { match: 'postgres', name: 'PostgreSQL', group: 'infra', icon: 'postgres', background: true },
  { match: 'mysql', name: 'MySQL', group: 'infra', icon: 'mysql', background: true },
  { match: 'mariadb', name: 'MariaDB', group: 'infra', icon: 'mariadb', background: true },
  { match: 'redis', name: 'Redis', group: 'infra', icon: 'redis', background: true },
  { match: 'jellyfin', name: 'Jellyfin', group: 'media', icon: 'jellyfin', port: 8096 },
  { match: 'plex', name: 'Plex', group: 'media', icon: 'plex', port: 32400 },
  { match: 'immich', name: 'Immich', group: 'media', icon: 'immich' },
  { match: 'grafana', name: 'Grafana', group: 'monitoring', icon: 'grafana' },
  { match: 'adguard', name: 'AdGuard Home', group: 'infra', icon: 'adguard-home' },
  { match: 'pihole', name: 'Pi-hole', group: 'infra', icon: 'pi-hole' },
];

function findByImage(image = '') {
  const img = image.toLowerCase();
  return CATALOG.find((c) => img.includes(c.match)) || null;
}

// Used for things discovered without an image (Traefik file routes, e.g. "omv-web").
function findByName(name = '') {
  const n = name.toLowerCase();
  return (
    CATALOG.find((c) => n === c.match || (c.aliases || []).includes(n)) ||
    CATALOG.find((c) => n.includes(c.match)) ||
    null
  );
}

function groupLabel(key) {
  return GROUPS[key] || key;
}

function iconUrl(icon) {
  if (!icon) return null;
  if (/^https?:\/\//.test(icon) || icon.startsWith('/')) return icon;
  return `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/${icon}.png`;
}

module.exports = { GROUPS, findByImage, findByName, groupLabel, iconUrl };
