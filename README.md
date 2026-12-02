# UGV Mission Planner (POC)

3D mission planning for Unmanned Ground Vehicles — FastAPI + PostGIS + Valhalla backend, CesiumJS frontend focused on Jalahalli, Bengaluru.

## Prerequisites

- Docker / Docker Compose
- Python 3.11+
- Node.js 20+

## Quick start

### 1. Start PostGIS + Valhalla

```bash
docker compose up -d
```

Wait until the DB is healthy (`docker compose ps`).

Valhalla downloads the southern-India OSM extract and builds tiles on first start
(into `./valhalla_data`). That can take a long time; later starts reuse tiles
(`use_tiles_ignore_pbf=True`). Service listens on **http://localhost:8002**.

### 2. Backend

```bash
cd backend
python -m venv .venv

# Windows
.venv\Scripts\activate
# macOS / Linux
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env   # DB :55432, Valhalla :8002
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Seed Jalahalli buildings/water obstacles (Overpass → PostGIS):

```bash
python scripts/seed_jalahalli_obstacles.py
```

API docs: http://localhost:8000/docs  
Health: http://localhost:8000/health  
Routing status: http://localhost:8000/api/routing/status

> Note: Postgres is exposed on **host port 55432** so it does not clash with a local PostgreSQL already using 5432.

### 3. Frontend

```bash
cd frontend
cp .env.example .env   # optional: set VITE_CESIUM_ION_TOKEN for Ion terrain
npm install
npm run dev
```

Open http://localhost:5173 — dark GCS UI with Cesium 3D map, road/direct routing, slope overlay, obstacles, and elevation chart.

## API overview

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | API + DB connectivity |
| POST | `/api/routes` | Create route (≥2 waypoints) |
| GET | `/api/routes` | List routes |
| GET | `/api/routes/{id}` | Get route |
| DELETE | `/api/routes/{id}` | Delete route |
| POST | `/api/routing/leg` | Road (Valhalla) or direct leg + obstacle check |
| GET | `/api/routing/obstacles` | GeoJSON buildings/water (Jalahalli bbox default) |
| GET | `/api/routing/status` | PostGIS obstacle counts + Valhalla readiness |

Waypoints: `{ "seq", "lat", "lon", "elevation" }`. Geometry is stored as PostGIS `LINESTRINGZ` in `(lon, lat, elevation)` order.

Direct mode enforces a **500 m** max leg (configurable) and rejects paths that intersect buildings/water.
