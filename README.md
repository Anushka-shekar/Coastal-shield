# CoastalShield AI — Autonomous Coastal & Maritime Intelligence Platform

# 🌊 CoastalShield AI
### Global, Evidence-First Maritime Intelligence & Satellite-Based Vessel Monitoring Platform

**Turning satellite observations, AIS vessel transmissions and AI-assisted investigation into explainable maritime intelligence.**

CoastalShield AI is a global maritime intelligence platform designed to monitor ocean regions, process satellite radar imagery, identify potential vessel detections, correlate satellite observations with AIS vessel transmissions, analyse unusual maritime activity and generate evidence-backed investigation reports.

The platform aims to combine satellite remote sensing, geospatial analysis, vessel tracking, anomaly detection and multi-agent artificial intelligence into one integrated system.

Unlike a basic vessel-tracking dashboard that displays only vessels transmitting AIS, CoastalShield aims to compare what satellites observe with what vessels report about their own positions.

**Project status:** Active development  
**Scope:** Global maritime monitoring  
**Primary satellite data source:** Copernicus Sentinel-1  
**AIS integration:** Modular, multi-provider architecture (under development)  
**AI approach:** Explainable analysis and multi-agent investigation (planned)

---

# 1. 🎯 Problem Statement

Maritime monitoring is challenging because no single data source provides a complete picture of activity at sea.

Some of the major limitations are:

- AIS-based tracking depends on vessels transmitting their positions.
- AIS data availability varies by geographical region and receiver coverage.
- Satellite imagery can identify objects that may not appear in AIS datasets, but radar detections do not automatically identify vessels.
- Satellite observations and AIS transmissions may have different acquisition times.
- Analysing vessel movement across large geographical regions requires combining multiple datasets.
- Missing or inconsistent information can lead to incorrect conclusions if data quality and coverage are ignored.
- Maritime analysts need understandable evidence, not just maps and unexplained alerts.

CoastalShield AI aims to address these challenges through a multi-source maritime intelligence workflow.

# 2. 💡 Proposed Solution

CoastalShield AI combines:

1. Global geographical region selection.
2. Sentinel-1 satellite scene discovery.
3. SAR measurement retrieval and preprocessing.
4. Radar-based target candidate detection.
5. AIS vessel data integration.
6. Satellite–AIS spatial and temporal correlation.
7. Maritime anomaly detection.
8. Multi-agent AI investigation.
9. Evidence-backed intelligence report generation.

The platform is designed to distinguish between confirmed observations, potential detections, unavailable information and analytical conclusions.

It does not automatically classify every unmatched satellite target as an illegal vessel.

---

# 3. 🚀 Complete Feature Roadmap

## PHASE 1 – Application Foundation & Core Architecture

**Status: Implemented**

Establishes the technical foundation of CoastalShield AI.

### Features

- Full-stack application architecture.
- Interactive web-based dashboard.
- Frontend and backend integration.
- API-based communication.
- Database integration for application records.
- Navigation across different intelligence modules.
- Reusable components for maps, data panels and dashboards.
- Initial maritime monitoring interface.
- Foundation for adding satellite data and AI services.

### Purpose

To build a scalable application foundation that supports future satellite processing, vessel tracking and intelligence workflows.

## PHASE 2 – Global Satellite Monitoring & Scene Discovery

**Status: Implemented**

Integrates the Copernicus Data Space Ecosystem (CDSE) to discover Sentinel-1 satellite scenes.

### Features

**1. Global region selection**
- Select geographical regions around the world.
- Search using predefined region presets.
- Enter custom geographical coordinates.
- Define a bounding box using west longitude, south latitude, east longitude and north latitude.
- Support antimeridian-crossing bounding boxes where applicable.

**2. Satellite scene catalogue**
- Search Sentinel-1 satellite scenes.
- Retrieve available scene metadata.
- Filter by acquisition date and geographical area.
- Display satellite mission and product information.
- Display acquisition timestamps and scene identifiers.
- Retrieve available polarization and product metadata.

**3. Interactive geographical visualisation**
- Display satellite scene footprints.
- Visualise geographical coverage on a 2D map.
- Provide a 3D Earth view.
- Select and inspect individual satellite scenes.

**4. Satellite data information**
- Display scene identifiers.
- Show acquisition dates.
- Show geographical coverage.
- Display available product information.
- Distinguish catalogue metadata from actual measurement data.

### Purpose

To allow users to discover satellite observations over selected maritime regions before processing the actual radar measurements.

## PHASE 3 – UI/UX & Intelligence Dashboard

**Status: Implemented**

Provides an interactive interface for exploring maritime information.

### Features

- Global command dashboard.
- 2D interactive geographical map.
- 3D Earth visualisation.
- Coastal monitoring interface.
- Satellite intelligence page.
- SAR–AIS correlation page.
- Vessel intelligence section.
- Investigation centre.
- Environmental monitoring section.
- AI intelligence interface.
- Reports section.
- Settings and application navigation.
- Search interface for vessels, cases and geographical regions.
- Data status indicators and visual information panels.

### Purpose

To make complex geospatial and maritime information accessible through a single interface.

## PHASE 4 – Sentinel-1 SAR Processing & Radar Target Candidate Detection

**Status: Pipeline implemented and demonstrated; further validation required.**

This phase converts actual Sentinel-1 radar measurements into geographically referenced radar target candidates.

### 4.1 Actual Sentinel-1 GRD measurement retrieval

- Retrieve actual Sentinel-1 GRD measurement data.
- Support VV and other available polarization bands where implemented.
- Handle CDSE authentication and measurement retrieval.
- Support locally available measurement files where applicable.
- Validate downloaded or locally supplied raster files.
- Ensure quicklook images are never substituted for actual radar measurements.

### 4.2 SAR preprocessing

- Read measurement rasters using geospatial processing libraries.
- Inspect raster dimensions, CRS and geotransform.
- Handle nodata and invalid pixels.
- Convert radar measurements into suitable analysis values.
- Generate processed radar visualisations.
- Prepare raster data for target candidate detection.

### 4.3 CA-CFAR target detection

Implement Cell Averaging – Constant False Alarm Rate (CA-CFAR) detection.

The algorithm:

- Examines a Cell Under Test (CUT).
- Uses surrounding training cells to estimate local background clutter.
- Uses guard cells to reduce contamination from nearby targets.
- Calculates a detection threshold.
- Identifies pixels that exceed the threshold.
- Groups detections into radar target candidates.

Configurable parameters include:

- CFAR threshold factor.
- Guard cell dimensions.
- Training cell dimensions.
- Polarization selection.
- Land masking.

**Important:** CFAR outputs are radar target candidates, not automatically confirmed ships.

### 4.4 Georeferencing

- Convert detected pixel positions into geographical coordinates.
- Preserve source scene identifiers.
- Generate geographical bounding boxes.
- Store detection metadata.
- Export detections in GeoJSON format.
- Associate each detection with its source satellite scene.

### 4.5 Detection visualisation

- Display processed SAR imagery.
- Overlay target candidate bounding boxes.
- Display candidate locations on the map.
- Inspect individual target details.
- Distinguish satellite scene footprints from radar target candidates.

### 4.6 Data validation

- Validate raster dimensions and coordinate systems.
- Check detection coordinates against scene coverage.
- Investigate possible land clutter and false positives.
- Track processing errors and incomplete jobs.
- Preserve zero-detection results rather than generating artificial detections.

### Purpose

To identify potential maritime objects from real radar measurements without depending exclusively on cooperative vessel tracking systems.

## PHASE 5 – AIS Integration & Satellite–AIS Correlation

**Status: Implemented with provider and correlation validation ongoing.**

This phase compares satellite-derived target candidates with AIS vessel reports.

### 5.1 AIS data provider integration

Integrate multiple AIS providers through a modular provider architecture.

Planned integrations include:

- AISStream.io – broader AIS data service, requiring API credentials.
- Digitraffic Finland – regional open AIS service.
- Additional suitable regional or global AIS providers in future.

Provider availability and coverage depend on the actual provider service, access permissions and geographical region.

### 5.2 AIS vessel information

Retrieve available vessel information such as:

- MMSI.
- Vessel name.
- Vessel type.
- Latitude and longitude.
- Speed over ground (SOG).
- Course over ground (COG).
- Heading.
- AIS transmission timestamp.
- Data source.
- Data retrieval timestamp.

### 5.3 AIS vessel visualisation

- Display AIS vessels on the geographical map.
- Show individual vessel details.
- Filter vessels by geographical area.
- Display available speed, course and identity information.
- Distinguish AIS-reported vessels from satellite detections.

### 5.4 Satellite–AIS correlation engine

Compare satellite target candidates with AIS observations using:

- Geographic distance.
- Satellite acquisition timestamp.
- AIS transmission timestamp.
- Maximum allowed matching distance.
- Maximum allowed time difference.
- Vessel movement information where available.

### 5.5 SOG/COG dead-reckoning projection

When valid vessel kinematics and timestamps are available:

- Estimate vessel position at the satellite acquisition time.
- Use speed and course information to estimate movement.
- Compare the projected AIS position with the SAR candidate.
- Record projection assumptions and time differences.

### 5.6 Correlation outcomes

The system distinguishes between:

- MATCHED – A plausible AIS vessel match was identified.
- UNMATCHED – No plausible AIS match was found despite adequate provider coverage and usable data.
- AMBIGUOUS – Multiple possible AIS matches exist.
- INSUFFICIENT_DATA – Required information is missing or inadequate.
- PROVIDER_COVERAGE_MISMATCH – The selected AIS provider does not cover the satellite region.
- AIS_DATA_UNAVAILABLE – AIS data could not be retrieved or is unavailable.

### 5.7 Explainable matching

Each correlation result should include:

- SAR detection ID.
- AIS MMSI and vessel name, if matched.
- Distance between observations.
- Time difference.
- Projected position, if calculated.
- Matching parameters.
- Confidence score.
- Explanation of the matching decision.

### 5.8 AIS provider coverage intelligence

A key planned enhancement is an automatic provider-selection system.

It will:

- Check the geographical coverage of available AIS providers.
- Compare provider coverage against the selected SAR scene.
- Identify providers suitable for the selected region.
- Check credentials and provider availability.
- Prevent correlation when geographical coverage is incompatible.
- Explain why a target could not be evaluated.

### 5.9 Correlation history

- Store previous correlation runs.
- Inspect previous results.
- Retrieve associated satellite scene information.
- Review matched, unmatched, ambiguous and insufficient-data counts.
- Maintain traceability between detections and AIS observations.

### Purpose

To compare what satellites observe with what AIS systems report, helping identify targets that require further investigation.

---

## PHASE 6 – Maritime Anomaly Detection

**Status: Planned – Not yet implemented.**

This phase analyses vessel movements and historical observations to identify unusual maritime behaviour.

### 6.1 AIS transmission gap analysis

- Identify prolonged gaps in AIS transmissions.
- Analyse the duration of reporting gaps.
- Examine the last known vessel position.
- Compare gaps against available geographical coverage.
- Distinguish possible coverage loss from unexplained reporting gaps.

### 6.2 Route deviation detection

- Analyse historical vessel trajectories.
- Compare actual movement with an available planned route or baseline.
- Identify significant deviations.
- Display deviation locations and timestamps.
- Estimate the extent of deviation.

### 6.3 Unexpected stopping and loitering

- Identify prolonged stationary behaviour.
- Detect repeated movement within a limited geographical area.
- Analyse unusual vessel movement patterns.
- Identify possible prolonged waiting or loitering events.

### 6.4 Speed anomaly detection

- Identify unusual changes in vessel speed.
- Detect sudden acceleration or deceleration.
- Compare movement with the vessel's available historical behaviour.
- Identify inconsistent movement reports.

### 6.5 Repeated unmatched satellite detections

- Track radar target candidates across multiple satellite observations.
- Identify repeated detections without corresponding AIS matches.
- Compare observations across different acquisition dates.
- Maintain detection history and location information.

### 6.6 Geographical risk analysis

- Define configurable areas of interest.
- Identify activity within selected monitoring zones.
- Support future integration of restricted-area and maritime boundary datasets.
- Generate alerts for selected geographical conditions.

### 6.7 Anomaly scoring and explanations

Each anomaly should contain:

- Anomaly type.
- Vessel or detection reference.
- Relevant geographical coordinates.
- Observation timestamps.
- Supporting data.
- Severity or priority.
- Explanation.
- Confidence and limitations.

**Important:** An anomaly is an indicator for further investigation, not proof of illegal maritime activity.

### Purpose

To move beyond identifying vessels and analyse how maritime activity changes over time.

---

## PHASE 7 – Multi-Agent AI Investigation System

**Status: Planned – Not yet implemented.**

This phase introduces an AI-assisted investigation workflow using specialised agents.

Rather than relying on a single chatbot, multiple agents will perform different analytical responsibilities.

### 7.1 Agent architecture

**1. Satellite Intelligence Agent**
- Retrieves relevant SAR detections.
- Analyses satellite scene metadata.
- Summarises radar target evidence.
- Identifies data quality limitations.

**2. AIS Intelligence Agent**
- Retrieves available vessel information.
- Examines vessel identity and transmission history.
- Summarises AIS observations.
- Identifies missing or inconsistent information.

**3. Anomaly Detection Agent**
- Examines detected anomalies.
- Reviews historical vessel movement.
- Identifies unusual behavioural patterns.
- Explains why an observation was flagged.

**4. Maritime Intelligence Agent**
- Combines information from satellite and AIS sources.
- Cross-checks available evidence.
- Identifies contradictions and missing evidence.
- Produces an evidence-based assessment.

**5. Investigation Coordinator Agent**
- Assigns investigation tasks.
- Coordinates specialist agents.
- Maintains the investigation workflow.
- Combines agent outputs.

**6. Report Generation Agent**
- Summarises investigation findings.
- Generates structured reports.
- Includes evidence references and limitations.
- Presents findings in understandable language.

### 7.2 AI investigation workflow

Example:

A satellite detects a radar target with no corresponding AIS match.

1. Satellite Agent retrieves the radar detection.
2. AIS Agent checks available vessel transmissions.
3. Anomaly Agent examines relevant historical observations.
4. Intelligence Agent compares the available evidence.
5. Coordinator Agent combines the findings.
6. Report Agent generates an investigation summary.

### 7.3 Conversational intelligence assistant

Planned capabilities:

- Explain technical terms such as SAR, AIS, CFAR, MMSI and SOG.
- Explain why a target was matched or unmatched.
- Summarise an anomaly.
- Answer questions about a selected vessel.
- Explain the evidence supporting an investigation.
- Explain missing information and data limitations.

### 7.4 Explainable AI

- Provide evidence references for AI-generated findings.
- Separate observed facts from AI interpretations.
- Identify uncertain conclusions.
- Avoid fabricating vessel identities or geographical information.
- Maintain investigation history.

### 7.5 Agent orchestration

Use a suitable multi-agent orchestration framework, such as LangGraph, to manage task execution, shared investigation state and agent communication.

### Purpose

To transform separate analytical outputs into a coordinated, understandable maritime investigation.

---

## PHASE 8 – Intelligence Reports, Alerts & Deployment

**Status: Planned – Not yet implemented.**

The final phase turns analytical results into useful investigation outputs.

### 8.1 Automated intelligence reports

Generate reports containing:

- Investigation ID.
- Selected geographical region.
- Satellite scene details.
- SAR target information.
- AIS matching results.
- Vessel information, where available.
- Anomaly observations.
- AI-generated explanations.
- Evidence references.
- Confidence information.
- Data quality limitations.

### 8.2 Report export

- Generate PDF investigation reports.
- Export relevant detection information.
- Include maps and geographical coordinates.
- Include observation timestamps.
- Preserve references to source datasets.
- Maintain historical reports.

### 8.3 Alert and notification system

- Configurable anomaly alerts.
- Notifications for selected geographical regions.
- Alerts for repeated unmatched detections.
- Notifications for specified vessel behaviour.
- Alert history and investigation status.

### 8.4 Historical maritime intelligence

- Maintain historical SAR observations.
- Store AIS vessel reports where permitted.
- Track recurring vessel detections.
- Compare activity across multiple dates.
- Display historical maritime activity.

### 8.5 Security and reliability

- Authentication and user management.
- Role-based access control.
- API security.
- Environment-based secret management.
- Input validation.
- Background job handling.
- Error monitoring.
- Logging and audit trails.
- Protection against unsafe URL and file inputs.

### 8.6 Deployment

- Containerised application deployment.
- Frontend hosting.
- Backend API deployment.
- Database deployment.
- Background processing services.
- Production environment configuration.
- End-to-end integration testing.
- Performance and reliability testing.

### Purpose

To deliver a usable, traceable and deployable maritime intelligence application.

---

# 4. 🌍 Additional Planned Capabilities

These capabilities can be introduced alongside the main phases as the platform matures.

| Feature | Description | Status |
|---|---|---|
| Global data coverage map | Visualise available satellite and AIS coverage | Planned |
| Automatic AIS provider selection | Select a compatible provider based on the region | Planned |
| Historical vessel tracking | Examine movement across multiple dates | Planned |
| Vessel identity history | Maintain vessel identity and associated observations | Planned |
| Maritime activity heatmaps | Visualise recurring activity by geographical area | Planned |
| Environmental monitoring | Explore ocean and environmental datasets | Existing interface; deeper analysis planned |
| Multi-source evidence fusion | Combine satellite, AIS and other legitimate data sources | Planned |
| Investigation timeline | Display the sequence of observations and analytical decisions | Planned |
| Data quality indicators | Show freshness, coverage and reliability of available information | Planned |
| Advanced vessel classification | Classify radar detections using validated ML models | Future enhancement |

---

# 5. 🧠 How CoastalShield AI Differs from Existing Platforms

CoastalShield is being developed in a domain where established maritime intelligence and vessel-monitoring platforms already exist.

Examples include:

- Global Fishing Watch
- MarineTraffic
- Windward
- Spire Maritime

These platforms provide capabilities such as vessel tracking, satellite-based monitoring, vessel activity analysis, identity information and maritime intelligence.

CoastalShield does not claim to invent satellite vessel detection, AIS tracking or SAR–AIS correlation.

Its intended differentiation is in how these capabilities are combined and exposed through an accessible, modular and evidence-first workflow.

### Our intended differentiation

**1. Global, modular data-source architecture**

Instead of depending on one AIS provider, CoastalShield is designed to support multiple regional and global providers.

The system will evaluate provider coverage before attempting correlation.

**2. Transparent satellite-to-AIS evidence chain**

Users should be able to follow the complete process:

Satellite scene → SAR raster → target candidate → AIS comparison → anomaly analysis → AI investigation → report.

**3. Coverage-aware intelligence**

A lack of AIS information should not automatically be treated as suspicious activity.

CoastalShield aims to explain whether information is missing because of provider coverage, unavailable transmissions, stale observations or insufficient data.

**4. Explainable correlation**

Rather than simply displaying a matched or unmatched status, the platform aims to explain the distance, time difference, movement projection and evidence behind each matching decision.

**5. Multi-agent investigation**

The planned AI architecture separates satellite analysis, AIS analysis, anomaly analysis, evidence assessment and report generation into specialised tasks.

**6. Accessible and extensible architecture**

The project aims to use modular integrations and open geospatial technologies wherever practical, allowing future developers to add data sources and analytical methods.

### Comparison

| Capability | CoastalShield AI vision | Existing platforms |
|---|---|---|
| AIS vessel tracking | Planned multi-provider integration | Already offered by established platforms |
| Satellite-based detections | Sentinel-1 processing pipeline | Offered by specialised platforms |
| SAR–AIS correlation | Core project capability | Already available in some platforms |
| Provider coverage validation | Planned core capability | Implementation varies |
| Transparent evidence chain | Central design objective | Implementation varies |
| Multi-agent investigation | Planned feature | Varies by platform |
| Student/developer extensibility | Open development project | Depends on platform and access |
| Evidence-backed reports | Planned | Offered in various forms |

**Our differentiator is the integration and transparency of the workflow, not a claim that every individual feature is new.**

---

# 6. 🏗️ Proposed System Architecture

The intended architecture consists of the following layers:

### Frontend
- React
- TypeScript
- Vite
- Tailwind CSS
- Interactive geospatial maps
- 3D globe visualisation
- Data visualisation components

### Backend and APIs
- Node.js
- Express
- REST API
- Background job coordination
- Provider integration services

### Satellite Processing Engine
- Python
- FastAPI
- Rasterio
- GDAL
- NumPy
- SciPy
- Geospatial processing libraries
- CA-CFAR detection

### Data Storage
- MongoDB
- Satellite scene metadata
- SAR detection records
- AIS observations
- Correlation results
- Investigation records
- Report history

### AI and Agent Orchestration
- LLM integration
- LangGraph or equivalent orchestration
- Specialised investigation agents
- Evidence-based response generation

### External Data Sources
- Copernicus Data Space Ecosystem
- Sentinel-1 GRD products
- AIS provider APIs
- Future environmental and maritime datasets

*Note: This represents the project's intended technology architecture. Individual integrations and components should be marked as implemented only after verification in the codebase.*

---

# 7. 🔄 End-to-End Workflow

The planned complete CoastalShield workflow:

1. User selects a geographical region.
2. The system searches for available Sentinel-1 scenes.
3. User selects a suitable satellite scene.
4. The backend retrieves actual GRD measurement data.
5. The SAR engine preprocesses the raster.
6. CA-CFAR identifies radar target candidates.
7. The system georeferences the candidates.
8. The AIS router checks compatible provider coverage.
9. The system retrieves available AIS observations.
10. The correlation engine compares SAR candidates and AIS positions.
11. Anomaly detection analyses available vessel behaviour and historical observations.
12. AI agents investigate relevant findings.
13. The system produces an evidence-backed intelligence report.

---

# 8. ⚠️ Data Limitations & Responsible Interpretation

CoastalShield is an analytical support system. It is not an authoritative maritime enforcement system.

Important limitations include:

- AIS does not represent every vessel.
- AIS reception depends on receiver coverage, provider access and data availability.
- Satellite acquisition and AIS transmission timestamps may differ.
- SAR detections can include clutter, offshore infrastructure and other non-vessel objects.
- CFAR detection is not equivalent to confirmed vessel identification.
- An unmatched target does not prove AIS manipulation or illegal activity.
- An anomaly does not establish criminal intent.
- AI-generated explanations must be traceable to actual evidence.
- Data freshness, geographical coverage and processing quality must be considered.

The platform aims to communicate uncertainty rather than hide it.

---

# 9. 📌 Current Development Status

| Phase | Description | Current status |
|---|---|---|
| Phase 1 | Application foundation | Implemented |
| Phase 2 | Global satellite monitoring | Implemented |
| Phase 3 | Dashboard and UI/UX | Implemented |
| Phase 4 | Sentinel-1 SAR processing | Pipeline demonstrated; further validation needed |
| Phase 5 | AIS integration and correlation | Implemented; provider and matching validation ongoing |
| Phase 6 | Maritime anomaly detection | Planned |
| Phase 7 | Multi-agent AI investigation | Planned |
| Phase 8 | Reports, alerts and deployment | Planned |

### Current validation priorities

- Verify SAR detections against actual sea regions and scene footprints.
- Validate land masking and false-positive reduction.
- Verify measurement retrieval and raster provenance.
- Test AIS correlation using geographically compatible providers.
- Validate temporal matching and movement projection.
- Ensure insufficient data and coverage mismatches are correctly represented.

---

# 10. 🎯 Long-Term Vision

The long-term goal of CoastalShield AI is to develop a global maritime intelligence platform that combines satellite observations, vessel tracking, geospatial analytics and AI-assisted investigation.

The platform aims to help users understand:

- What is happening in a selected maritime region?
- What objects have been detected by satellite imagery?
- Which detections can be associated with reported vessels?
- Where is vessel information unavailable?
- What unusual patterns are visible in historical observations?
- What evidence supports an investigation?
- What additional information is required before drawing a conclusion?

**CoastalShield AI – Observe the oceans. Correlate the evidence. Understand maritime activity.**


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

