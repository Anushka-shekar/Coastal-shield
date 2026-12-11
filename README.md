# CoastalShield AI — Autonomous Coastal & Maritime Intelligence Platform

**Evidence-first global maritime monitoring combining Copernicus Sentinel-1 SAR imagery, modular AIS vessel tracking, deterministic anomaly detection, LangGraph multi-agent investigation, alerting, PDF reporting, and audit security.**

---

## 1. Project Overview

CoastalShield AI integrates multi-sensor maritime intelligence into one unified command platform:

1. **Global Satellite Discovery (CDSE STAC v1)**: Worldwide Sentinel-1 GRD search with custom or preset bounding boxes, including antimeridian support.
2. **Real Sentinel-1 SAR Processing**: Authenticated CDSE / open-archive COG GeoTIFF retrieval, dB radiometric calibration, land/clutter masking, and 2D CA-CFAR radar target candidate detection with WGS84 georeferencing.
3. **Modular AIS Integration & SAR–AIS Correlation**: Region-aware AIS provider adapters (Digitraffic Finland open REST, BarentsWatch Norway OAuth2, pluggable Global Commercial AIS Gateway, plus deprecated AISStream.io adapter), coverage validation, stale-record filtering, and SOG/COG dead-reckoning correlation.
4. **Deterministic Anomaly Detection Engine (`v1.0.0-deterministic`)**: Rule-based evaluation across 8 anomaly categories (`DARK_VESSEL_CANDIDATE`, `SAR_AIS_INCONSISTENCY`, `AIS_GAP`, `SPEED_ANOMALY`, `LOITERING`, `UNUSUAL_STOP`, `ROUTE_DEVIATION`, `POSSIBLE_RENDEZVOUS`) with strict separation of operational severity vs. data-quality confidence and SHA-256 deduplication.
5. **Multi-Agent AI Investigation Engine (LangGraph)**: 6-node coordinated workflow (`SAR Analysis`, `AIS Investigation`, `Behaviour Analysis`, `Geospatial Analysis`, `Evidence Verification`, `Investigation Report`) with OpenAI-compatible / Gemini / Ollama support and automatic deterministic fallback.
6. **Evidence-Based Investigation Reports & PDF Export**: Persistent structured reports distinguishing verified facts from unverified hypotheses, downloadable as valid multi-page PDF files (`GET /api/reports/investigations/{id}/pdf`).
7. **Alert Centre & Notification Dispatch**: Deduplicated alert generation from eligible anomalies, configurable category/severity/coverage preferences, in-app notification bell with unread count, acknowledge/resolve/dismiss audit trail, and optional SMTP email dispatch.
8. **Hardening & Deployment**: Optional constant-time API key / Bearer authentication (`API_AUTH_ENABLED`), security response headers, sanitized exception handling, structured rotating logs, SQLAlchemy ORM persistence (SQLite default / PostgreSQL+PostGIS ready), and Docker Compose deployment configuration.

---

## 2. System Architecture

```text
React 18 + Vite + TypeScript + Tailwind + Leaflet + CesiumJS (3D Earth) + Recharts
                                     │
                              HTTP / REST (JSON / PDF)
                                     ▼
FastAPI Backend (CORS, Security Headers, Optional API-Key Auth, Audit Logging)
  ├── Satellite Service     ──> Copernicus CDSE STAC / OData / Planetary Computer
  ├── SAR Pipeline          ──> Rasterio + NumPy + SciPy + Shapely (2D CA-CFAR)
  ├── AIS Provider Adapters ──> Digitraffic REST | BarentsWatch OAuth2 | Global Gateway
  ├── Correlation Engine    ──> Coverage Check + Spatial/Temporal + Dead-Reckoning
  ├── Anomaly Engine        ──> 8 Deterministic Rules + SQLAlchemy Deduplication
  ├── LangGraph Orchestrator──> 6 Sequential Agents + OpenAI / Gemini / Ollama / Fallback
  └── Reports & Alerts      ──> PDF 1.4 Writer + In-App Bell + Optional SMTP Dispatch
                                     │
                                     ▼
SQLAlchemy 2.0 ORM Storage (SQLite operational DB or PostgreSQL + PostGIS via DATABASE_URL)
```

---

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS, React Router, Lucide Icons, Recharts, React Leaflet, CesiumJS, Framer Motion, jsPDF |
| **Backend** | Python 3.12, FastAPI, Pydantic v2, Pydantic Settings, SQLAlchemy 2.0, HTTPX, LangGraph 1.x |
| **Remote Sensing** | Copernicus Data Space Ecosystem (CDSE STAC v1 / OData), Rasterio, NumPy, SciPy, Shapely, Pillow |
| **Database** | SQLite operational database (`coastalshield.db`, auto-initialized) or PostgreSQL 16 + PostGIS 3.4 |
| **Deployment** | Docker, Docker Compose, Uvicorn, Nginx reverse proxy |

---

## 4. Data Providers & Geographic Limitations

CoastalShield AI **never fabricates live AIS vessels, SAR detections, or email deliveries** when a provider lacks coverage or credentials:

| Provider | Coverage Zone | Auth Required | Notes & Limitations |
| --- | --- | --- | --- |
| **Copernicus CDSE Sentinel-1** | Global | No for STAC; CDSE OAuth2/S3 (or open archive fallback) for GRD pixels | Search returns real STAC footprints worldwide; raw GRD measurement download requires credentials unless COG open archive matches. |
| **Digitraffic Finland AIS** | Baltic Sea / Gulf of Finland (`14.0°E–31.5°E, 55.5°N–66.5°N`) | None (`CC-BY-4.0`) | Live snapshot only; no historical archive and no coverage outside Baltic/Finnish waters. Incompatible scenes return `PROVIDER_COVERAGE_MISMATCH`. |
| **BarentsWatch AIS** | Norwegian Sea & Arctic (`-5°E–36°E, 56°N–75.5°N`) | `BARENTSWATCH_CLIENT_ID` & `BARENTSWATCH_CLIENT_SECRET` | Free developer OAuth2 registration required; regional northern Europe only. |
| **Global AIS Partner Gateway** | Global (provider-dependent) | `GLOBAL_AIS_API_URL` & `GLOBAL_AIS_API_KEY` | Standardized GeoJSON REST adapter for commercial or satellite AIS subscriptions. |
| **AISStream.io (Legacy)** | Global | `AISSTREAM_API_KEY` | **Deprecated**: AISStream announced shutdown on Dec 31, 2026 and disabled new key creation. Preserved as legacy reference only. |

---

## 5. Local Setup & Installation

### Prerequisites
- Python 3.12+
- Node.js 20+ and npm

### Backend Setup
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
# Edit backend/.env locally if adding CDSE, BarentsWatch, LLM, or SMTP credentials
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend Setup
```powershell
cd frontend
npm install
copy .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

- **Frontend URL**: `http://127.0.0.1:5173`
- **Backend API & Swagger Docs**: `http://127.0.0.1:8000/docs`

---

## 6. Environment Variables (`backend/.env`)

Copy `backend/.env.example` to `backend/.env`. All credentials stay strictly on the backend:

| Variable | Default / Purpose |
| --- | --- |
| `ENVIRONMENT`, `LOG_LEVEL`, `LOG_FILE` | Runtime mode, logging verbosity, optional rotating log file path |
| `DATABASE_URL` | Optional PostgreSQL+PostGIS SQLAlchemy URL; falls back to SQLite when empty |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins |
| `API_AUTH_ENABLED`, `API_ACCESS_TOKEN` | Enable constant-time `X-API-Key` / `Authorization: Bearer` checks on protected mutations |
| `CDSE_USERNAME`, `CDSE_PASSWORD`, `CDSE_S3_ACCESS_KEY`, `CDSE_S3_SECRET_KEY` | Optional Copernicus CDSE credentials for protected Sentinel-1 GRD downloads |
| `AIS_DEFAULT_PROVIDER`, `BARENTSWATCH_CLIENT_ID`, `BARENTSWATCH_CLIENT_SECRET`, `GLOBAL_AIS_API_URL`, `GLOBAL_AIS_API_KEY` | Modular AIS data sources |
| `LLM_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | Optional LLM narrative synthesis (falls back deterministically when unset) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_USE_TLS`, `SMTP_FROM_EMAIL` | Optional SMTP relay for alert emails |

Frontend environment (`frontend/.env`):
- `VITE_API_BASE_URL` (default `http://127.0.0.1:8000/api`)
- `VITE_API_ACCESS_TOKEN` (only needed if backend sets `API_AUTH_ENABLED=true`)

---

## 7. API Endpoints Overview

| Group | Key Endpoints |
| --- | --- |
| **Health & Security** | `GET /api/health`, `GET /api/settings/overview`, `GET /api/settings/audit-logs` |
| **Phase 1–2 Sample Views** | `GET /api/dashboard/summary`, `GET /api/vessels`, `GET /api/investigations`, `GET /api/environment/alerts`, `GET /api/coverage` |
| **Satellite & SAR (Phases 3–4)** | `GET /api/satellite/health`, `POST /api/satellite/search`, `POST /api/satellite/jobs`, `GET /api/satellite/jobs/{id}`, `GET /api/satellite/jobs/{id}/detections`, `GET /api/satellite/jobs/{id}/geojson` |
| **AIS & Correlation (Phase 5)** | `GET /api/ais/providers`, `POST /api/ais/fetch`, `GET /api/ais/batches`, `GET /api/ais/vessels`, `POST /api/ais/correlate`, `GET /api/ais/correlations` |
| **Anomaly Engine (Phase 6)** | `GET /api/anomalies/summary`, `POST /api/anomalies/analyze`, `GET /api/anomalies`, `GET /api/anomalies/category/{cat}`, `GET /api/anomalies/severity/{sev}`, `GET /api/anomalies/sar-job/{job}`, `GET /api/anomalies/history`, `GET /api/anomalies/{id}` |
| **Multi-Agent AI (Phase 7)** | `GET /api/ai-investigations/llm-status`, `GET /api/ai-investigations/summary`, `POST /api/ai-investigations/run`, `GET /api/ai-investigations`, `GET /api/ai-investigations/{id}` |
| **Reports (Phase 8)** | `GET /api/reports`, `POST /api/reports/investigations/generate`, `GET /api/reports/investigations`, `GET /api/reports/investigations/{id}`, `GET /api/reports/investigations/{id}/pdf` |
| **Alerts & Notifications (Phase 8)** | `GET /api/alerts/summary`, `GET /api/alerts`, `POST /api/alerts/evaluate`, `POST /api/alerts/{id}/action`, `GET/PUT /api/alerts/preferences`, `GET /api/alerts/notifications/history`, `POST /api/alerts/notifications/mark-read` |

---

## 8. Docker Deployment Guide

Container artifacts are provided in `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, and `docker-compose.yml`:

```powershell
# 1. Configure backend/.env (set API_AUTH_ENABLED=true, API_ACCESS_TOKEN, and DATABASE_URL)
copy backend\.env.example backend\.env

# 2. Build & start PostGIS + Backend + Frontend (Nginx on port 8080)
docker compose up --build -d
```

- Production Nginx serves the SPA on port `8080` and proxies `/api/*` directly to `backend:8000`.
- *Deployment Verification Note*: Container files are authored and validated syntactically, while live execution in this workspace was verified locally via Uvicorn (`8000`) and Vite (`5173`) rather than a remote cloud cluster.

---

## 9. UI & Screenshots Reference

Core navigable views:
- **Dashboard** (`/`) & **Coastal Monitoring** (`/coastal-monitoring`)
- **Satellite Intelligence** (`/satellite`)
- **SAR–AIS Correlation** (`/ais-correlation`)
- **Anomaly Detection** (`/anomalies`)
- **AI Investigation Centre** (`/ai-intelligence`)
- **Alert Centre** (`/alerts`)
- **Reports** (`/reports`)
- **Settings & Audit Overview** (`/settings`)

Live UI screenshots captured during verification runs are stored in the project verification session evidence folder.

---

## 10. Known Limitations

1. **Global Historical AIS Coverage**: Open AIS telemetry in this workspace comes from Digitraffic Finland (Baltic Sea snapshots only); non-European oceans require configuring `BarentsWatch` or a commercial provider via `GLOBAL_AIS_API_URL`.
2. **External Dependencies**: Live LLM narratives require `OPENAI_API_KEY`, `GEMINI_API_KEY`, or `OLLAMA_BASE_URL`; email alert delivery requires valid `SMTP_*` server credentials; otherwise deterministic synthesis and in-app notifications operate without inventing external confirmations.
3. **Sample Phase 1 Tabs**: Original Phase 1 overview datasets (`Dashboard`, `Vessel Intelligence`, `Investigation Center`, `Environmental Monitoring`, and the `Global Analytics & Samples` tab inside `Reports`) remain clearly labelled `SAMPLE DATA` alongside real Phase 3–8 intelligence modules.
4. **No Automated Legal Verdict**: SAR detections remain radar target candidates, and Phase 6/7 anomalies/alerts never assert illegal activity without human analyst corroboration.
