# CoastalShield AI — Autonomous Coastal & Maritime Intelligence Platform

**Current Stage:** Phase 1 — Project Foundation (Demo / Sample Data Only)

CoastalShield AI is a maritime security and coastal environmental intelligence platform designed to unify satellite imagery analysis, AIS vessel tracking, anomaly detection, environmental monitoring, and evidence-backed reporting.

> **Phase 1 Notice:** All metrics, map markers, vessel records, investigation cases, environmental alerts, and reports in Phase 1 are **static sample data**. Live satellite feeds, AIS ingestion, PostGIS persistence, anomaly pipelines, and multi-agent AI execution are not connected yet.

---

## Project Structure

```text
coastal-shield/
├── backend/
│   ├── app/
│   │   ├── api/routes/
│   │   │   ├── dashboard.py
│   │   │   ├── environment.py
│   │   │   ├── health.py
│   │   │   ├── investigations.py
│   │   │   ├── reports.py
│   │   │   └── vessels.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   └── database.py
│   │   ├── schemas/
│   │   │   ├── common.py
│   │   │   ├── dashboard.py
│   │   │   ├── environment.py
│   │   │   ├── investigation.py
│   │   │   ├── report.py
│   │   │   └── vessel.py
│   │   ├── services/
│   │   │   ├── dashboard_service.py
│   │   │   ├── environment_service.py
│   │   │   ├── investigation_service.py
│   │   │   ├── report_service.py
│   │   │   ├── sample_data.py
│   │   │   └── vessel_service.py
│   │   └── main.py
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── types/
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── .gitignore
└── README.md
```

---

## Quick Start

### 1. Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

API docs will be available at `http://127.0.0.1:8000/docs`.

### 2. Frontend (React + Vite + TypeScript)

```powershell
cd frontend
npm install
copy .env.example .env
npm run dev
```

Frontend will be available at `http://127.0.0.1:5173`.

---

## Implemented Phase 1 Endpoints

- `GET /api/health` — Backend health and planned database readiness status
- `GET /api/settings/overview` — Non-sensitive environment & Phase 1 feature flag summary
- `GET /api/dashboard/summary` — KPI cards, recent observations, activity series, cases, and environmental indicators
- `GET /api/vessels` — Sample vessel observations with region, status, source, and search filters
- `GET /api/investigations` — Sample investigation cases with status and severity filters
- `GET /api/environment/alerts` — Sample coastal environmental alerts and indicators
- `GET /api/reports` — Sample intelligence report previews
