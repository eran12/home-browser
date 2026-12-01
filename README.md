# home-browser

A start page for everything running on the home server. It finds services by itself, so the list stays
current when you add or remove containers.

## How services are discovered

| Source | What it gives |
| --- | --- |
| Docker containers | Every container, running or stopped. Updates within ~2 seconds via Docker events. |
| Traefik labels (`traefik.http.routers.*.rule`) | The `https://` domain of the service. |
| Published ports (`0.0.0.0:PORT`) | A LAN link `http://SERVER_HOST:PORT`. Ports bound to `127.0.0.1` are skipped. |
| `network_mode: host` | The app's usual port, from the built-in catalog (`backend/src/catalog.js`). |
| Traefik file provider (`dynamic.yml`) | Routes to apps outside Docker (OMV, CasaOS…). Matched to a container by port when possible. |
| Custom links (UI) | Anything else, e.g. the router. |

Containers without any address (databases, brokers, helpers) go to the collapsed "background services" section.
Every visible service gets a health dot from a periodic HTTP check.

## Controlling a service from docker-compose

```yaml
labels:
  homepage.name: Jellyfin
  homepage.group: מדיה
  homepage.url: https://tv.example.com   # main link
  homepage.port: "8096"                  # for network_mode: host
  homepage.icon: jellyfin                # dashboard-icons slug or image URL
  homepage.description: Movies and shows
  homepage.hide: "true"                  # never show
```

You can also rename, regroup, hide or pick the main link from the page (pencil button). Those edits are stored
in `/data/overrides.json`; custom links in `/data/links.json`.

## Run

```bash
cp .env.example .env   # set SERVER_HOST, and TRAEFIK_DYNAMIC_FILE if you use Traefik's file provider
docker compose up -d
```

## Develop

```bash
cd backend && npm install && SERVER_HOST=192.168.1.10 DATA_DIR=./data npm run dev
cd frontend && npm install && npm run dev   # http://localhost:5173, proxies /api to :3000
```
