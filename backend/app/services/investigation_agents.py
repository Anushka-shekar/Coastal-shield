from datetime import datetime, timezone
from time import perf_counter
from typing import Any, Optional, TypedDict

from app.schemas.ais import AisFetchResponse, AisVesselReport, CorrelationResult
from app.schemas.ai_investigation import (
    AgentFinding,
    AgentRunStatus,
    AgentTimelineStep,
    ConfidenceLevel,
    InvestigationStatus,
)
from app.schemas.anomaly import AnomalyRecord
from app.schemas.sar_processing import RadarTargetCandidate, SarProcessingJob
from app.schemas.satellite import SatelliteObservation
from app.services.ais_correlation_service import haversine_km
from app.services.llm_provider_service import synthesize_structured_report


class InvestigationGraphState(TypedDict, total=False):
    # Input context assembled by Orchestrator from Phase 3-6 records
    trigger_type: str
    primary_anomaly: Optional[AnomalyRecord]
    related_anomalies: list[AnomalyRecord]
    sar_job: Optional[SarProcessingJob]
    sar_detections: list[RadarTargetCandidate]
    target_detection_ids: list[str]
    satellite_observation: Optional[SatelliteObservation]
    correlation: Optional[CorrelationResult]
    ais_batches: list[AisFetchResponse]
    target_mmsi: Optional[str]
    target_coords: Optional[tuple[float, float]]
    simulated_conflicts: list[str]

    # Mutable workflow accumulators across LangGraph nodes
    workflow_status: InvestigationStatus
    agent_timeline: list[AgentTimelineStep]
    agent_findings: list[AgentFinding]
    satellite_references: list[dict[str, Any]]
    ais_references: list[dict[str, Any]]

    # Evidence Verification Agent outputs
    verified_observations: list[str]
    unverified_claims: list[str]
    missing_evidence: list[str]
    contradictory_evidence: list[str]
    overall_confidence: ConfidenceLevel
    confidence_rationale: str
    requires_review: bool

    # Investigation Report Agent outputs
    final_status: InvestigationStatus
    final_explanation: str
    recommended_next_steps: list[str]
    llm_provider_used: str
    llm_status: str
    llm_note: str


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _basin_context(lat: Optional[float], lon: Optional[float]) -> str:
    if lat is None or lon is None:
        return "Geographic coordinates unavailable"
    if 14.0 <= lon <= 31.5 and 53.0 <= lat <= 66.5:
        return "Baltic Sea / Gulf of Finland corridor (Digitraffic coastal coverage region)"
    if 64.0 <= lon <= 78.0 and 5.0 <= lat <= 26.0:
        return "Arabian Sea / Northern Indian Ocean"
    if 95.0 <= lon <= 106.0 and -2.0 <= lat <= 8.0:
        return "Strait of Malacca / Andaman–Singapore transit corridor"
    if -6.0 <= lon <= 36.5 and 30.0 <= lat <= 46.5:
        return "Mediterranean Sea basin"
    if -5.0 <= lon <= 36.0 and 56.0 <= lat <= 75.5:
        return "Norwegian Sea / Arctic European sector"
    return f"Open maritime zone at ({lat:.4f}, {lon:.4f})"


def _append_step(
    state: InvestigationGraphState,
    *,
    step_order: int,
    workflow_state: InvestigationStatus,
    finding: AgentFinding,
    started_at: str,
    t0: float,
) -> dict[str, Any]:
    completed_at = _utc_now()
    dur_ms = round((perf_counter() - t0) * 1000.0, 2)
    step = AgentTimelineStep(
        step_order=step_order,
        agent_id=finding.agent_id,
        agent_name=finding.agent_name,
        workflow_state=workflow_state,
        status=finding.status,
        started_at=started_at,
        completed_at=completed_at,
        duration_ms=dur_ms,
        summary=finding.summary,
    )
    timeline = list(state.get("agent_timeline", []))
    timeline.append(step)
    findings = list(state.get("agent_findings", []))
    findings.append(finding)
    return {
        "workflow_status": workflow_state,
        "agent_timeline": timeline,
        "agent_findings": findings,
    }


def sar_analysis_agent(state: InvestigationGraphState) -> dict[str, Any]:
    """Agent 1: Reviews SAR scene metadata, CFAR parameters, and target radar detections."""
    t0 = perf_counter()
    started = _utc_now()
    sar_job = state.get("sar_job")
    detections = state.get("sar_detections", [])
    target_ids = set(state.get("target_detection_ids", []))
    sat_obs = state.get("satellite_observation")

    focused = [d for d in detections if d.detection_id in target_ids] if target_ids else detections[:5]
    observations: list[str] = []
    gaps: list[str] = []
    refs: list[str] = []
    sat_ref_objs: list[dict[str, Any]] = []

    if sar_job is None and sat_obs is None and not focused:
        status: AgentRunStatus = "insufficient_data"
        summary = "No Phase 4 Sentinel-1 SAR job or radar detection evidence is linked to this event."
        gaps.append("No Sentinel-1 SAR scene or radar candidate detections were available for cross-checking.")
    else:
        status = "completed"
        if sar_job:
            refs.append(sar_job.job_id)
            refs.append(sar_job.scene_id)
            rm = sar_job.raster_metadata
            observations.append(
                f"Phase 4 job {sar_job.job_id} processed Sentinel-1 scene {sar_job.scene_id} ({sar_job.polarization} band)."
            )
            if rm:
                observations.append(
                    f"Raster retrieval='{rm.retrieval_method}', CRS='{rm.crs}', approx spacing={rm.approx_pixel_spacing_m:.1f}m, "
                    f"bounds={rm.bounds_wgs84}."
                )
            observations.append(
                f"Scene acquired {sar_job.scene_acquired_at or 'unknown time'}; CFAR identified {sar_job.detections_count} total radar candidates."
            )
            sat_ref_objs.append(
                {
                    "job_id": sar_job.job_id,
                    "scene_id": sar_job.scene_id,
                    "acquired_at": sar_job.scene_acquired_at,
                    "polarization": sar_job.polarization,
                    "detections_count": sar_job.detections_count,
                    "bounds_wgs84": rm.bounds_wgs84 if rm else None,
                }
            )
        if sat_obs:
            observations.append(
                f"CDSE STAC product '{sat_obs.id}' (platform={sat_obs.platform or 'Sentinel-1'}, mode={sat_obs.instrument_mode or 'IW'})."
            )
        for d in focused:
            refs.append(d.detection_id)
            observations.append(
                f"Radar candidate {d.detection_id} at ({d.latitude:.4f}, {d.longitude:.4f}): "
                f"SNR={d.snr_sigma:.1f} sigma, peak={d.peak_backscatter_db:.1f} dB, area={d.estimated_area_m2:.0f} m². "
                "NOTE: SAR detection alone represents an unconfirmed radar reflector candidate, NOT a verified ship identity."
            )
        if not focused:
            status = "partial"
            gaps.append("SAR job exists, but no specific radar detection matched target selection criteria.")

        summary = (
            f"Reviewed SAR scene {sar_job.scene_id if sar_job else 'N/A'} with {len(focused)} focused "
            "radar candidate(s); preserved candidate-vs-confirmed-vessel distinction."
        )

    finding = AgentFinding(
        agent_id="sar-analysis-agent",
        agent_name="SAR Analysis Agent",
        role="Sentinel-1 imagery metadata & CA-CFAR candidate evidence reviewer",
        status=status,
        summary=summary,
        key_observations=observations,
        data_gaps=gaps,
        evidence_refs=refs,
        structured_data={"focused_detection_count": len(focused), "sar_job_id": sar_job.job_id if sar_job else None},
    )
    out = _append_step(
        state,
        step_order=1,
        workflow_state="EVIDENCE_COLLECTION",
        finding=finding,
        started_at=started,
        t0=t0,
    )
    existing_sat_refs = list(state.get("satellite_references", []))
    existing_sat_refs.extend(sat_ref_objs)
    out["satellite_references"] = existing_sat_refs
    return out


def ais_investigation_agent(state: InvestigationGraphState) -> dict[str, Any]:
    """Agent 2: Evaluates AIS vessel reports, provider coverage compatibility, gaps, and freshness."""
    t0 = perf_counter()
    started = _utc_now()
    corr = state.get("correlation")
    batches = state.get("ais_batches", [])
    mmsi = state.get("target_mmsi")

    observations: list[str] = []
    gaps: list[str] = []
    refs: list[str] = []
    ais_ref_objs: list[dict[str, Any]] = []
    coverage_mismatch = False

    if corr is not None:
        refs.append(corr.correlation_id)
        if not corr.coverage_compatible or corr.evaluation_outcome == "PROVIDER_COVERAGE_MISMATCH":
            coverage_mismatch = True
            gaps.append(
                f"PROVIDER COVERAGE MISMATCH: Provider '{corr.ais_provider}' ({corr.provider_coverage_bbox}) "
                f"does not cover SAR scene bounds ({corr.scene_bbox})."
            )
        else:
            observations.append(
                f"AIS provider '{corr.ais_provider}' covers target scene; {corr.summary.ais_vessels_within_time_window} fresh AIS "
                f"vessels fell within correlation window ({corr.summary.stale_ais_vessels_excluded} stale excluded)."
            )

    matching_reports: list[AisVesselReport] = []
    for b in batches:
        refs.append(b.batch_id)
        for v in b.vessels:
            if mmsi and str(v.mmsi) == str(mmsi):
                matching_reports.append(v)

    if corr is not None and mmsi:
        for v in corr.ais_vessels:
            if str(v.mmsi) == str(mmsi) and v not in matching_reports:
                matching_reports.append(v)

    matching_reports.sort(key=lambda x: x.ais_timestamp)

    if mmsi:
        if matching_reports:
            latest = matching_reports[-1]
            observations.append(
                f"Vessel MMSI {latest.mmsi} ({latest.vessel_name or 'unnamed'}, type={latest.vessel_type or 'unknown'}) "
                f"observed {len(matching_reports)} time(s); latest at ({latest.latitude:.4f}, {latest.longitude:.4f}) "
                f"SOG={latest.speed_knots} kn, COG={latest.course_deg} deg, nav='{latest.nav_status or 'N/A'}' ({latest.ais_timestamp})."
            )
            for rep in matching_reports[-4:]:
                ais_ref_objs.append(
                    {
                        "mmsi": rep.mmsi,
                        "vessel_name": rep.vessel_name,
                        "latitude": rep.latitude,
                        "longitude": rep.longitude,
                        "speed_knots": rep.speed_knots,
                        "course_deg": rep.course_deg,
                        "ais_timestamp": rep.ais_timestamp,
                        "provider": rep.provider,
                    }
                )
            if len(matching_reports) < 2:
                gaps.append("Only 1 AIS snapshot timestamp found for this MMSI; historical track continuity is missing.")
        else:
            gaps.append(f"No valid AIS reports found in retrieved batches for MMSI {mmsi}.")
    elif corr is not None and not coverage_mismatch:
        observations.append(
            f"Target event has no correlated MMSI; {len(batches)} AIS batch(es) checked inside region."
        )
    elif not batches:
        gaps.append("No AIS observation batches were retrieved or linked for this region.")

    if coverage_mismatch or (not matching_reports and mmsi) or (not batches and corr is None):
        status: AgentRunStatus = "insufficient_data"
    elif gaps:
        status = "partial"
    else:
        status = "completed"

    summary = (
        f"AIS check complete ({len(matching_reports)} report(s) for MMSI {mmsi})"
        if mmsi
        else f"AIS coverage & batch check across {len(batches)} batch(es); coverage_mismatch={coverage_mismatch}."
    )

    finding = AgentFinding(
        agent_id="ais-investigation-agent",
        agent_name="AIS Investigation Agent",
        role="AIS telemetry, freshness, and regional provider coverage validator",
        status=status,
        summary=summary,
        key_observations=observations,
        data_gaps=gaps,
        evidence_refs=refs,
        structured_data={
            "mmsi": mmsi,
            "report_count": len(matching_reports),
            "coverage_mismatch": coverage_mismatch,
            "batch_count": len(batches),
        },
    )
    out = _append_step(
        state,
        step_order=2,
        workflow_state="EVIDENCE_COLLECTION",
        finding=finding,
        started_at=started,
        t0=t0,
    )
    out["ais_references"] = ais_ref_objs
    return out


def behaviour_analysis_agent(state: InvestigationGraphState) -> dict[str, Any]:
    """Agent 3: Interprets Phase 6 deterministic anomaly rules, thresholds, and triggers."""
    t0 = perf_counter()
    started = _utc_now()
    primary = state.get("primary_anomaly")
    related = state.get("related_anomalies", [])

    all_anoms = ([primary] if primary else []) + [
        a for a in related if not primary or a.anomaly_id != primary.anomaly_id
    ]
    observations: list[str] = []
    gaps: list[str] = []
    refs: list[str] = []

    if not all_anoms:
        status: AgentRunStatus = "insufficient_data"
        summary = "No Phase 6 anomaly triggers recorded for the selected entity."
        gaps.append("No deterministic anomaly trigger available to characterize behavioral deviations.")
    else:
        status = "completed"
        for a in all_anoms[:6]:
            refs.append(a.anomaly_id)
            observations.append(
                f"[{a.category}] {a.anomaly_id}: severity={a.severity}, rule_confidence={a.confidence_level}, "
                f"rule='{a.rule_name}' ({a.rule_version}), thresholds={a.threshold_used}, "
                f"evidence={a.evidence}."
            )
        summary = (
            f"Evaluated {len(all_anoms)} Phase 6 anomaly record(s); primary category={all_anoms[0].category} "
            f"(severity={all_anoms[0].severity})."
        )

    finding = AgentFinding(
        agent_id="behaviour-analysis-agent",
        agent_name="Behaviour Analysis Agent",
        role="Phase 6 deterministic anomaly rule & kinematic pattern interpreter",
        status=status,
        summary=summary,
        key_observations=observations,
        data_gaps=gaps,
        evidence_refs=refs,
        structured_data={"anomaly_categories": [a.category for a in all_anoms]},
    )
    return _append_step(
        state,
        step_order=3,
        workflow_state="EVIDENCE_COLLECTION",
        finding=finding,
        started_at=started,
        t0=t0,
    )


def geospatial_analysis_agent(state: InvestigationGraphState) -> dict[str, Any]:
    """Agent 4: Analyses geographic basin context and spatial proximity using real coordinates."""
    t0 = perf_counter()
    started = _utc_now()
    coords = state.get("target_coords")
    batches = state.get("ais_batches", [])
    detections = state.get("sar_detections", [])
    target_mmsi = state.get("target_mmsi")
    target_det_ids = set(state.get("target_detection_ids", []))

    observations: list[str] = []
    gaps: list[str] = []
    nearby_ais: list[dict[str, Any]] = []
    nearby_sar: list[dict[str, Any]] = []

    if coords is None:
        status: AgentRunStatus = "insufficient_data"
        summary = "No valid WGS84 latitude/longitude coordinates available for spatial analysis."
        gaps.append("Coordinates missing; nearby spatial traffic and basin context cannot be verified.")
    else:
        lat, lon = coords
        basin = _basin_context(lat, lon)
        observations.append(f"Event position ({lat:.4f}, {lon:.4f}) lies inside: {basin}.")

        seen_mmsi: set[str] = set()
        for b in reversed(batches):
            for v in b.vessels:
                if target_mmsi and str(v.mmsi) == str(target_mmsi):
                    continue
                if str(v.mmsi) in seen_mmsi:
                    continue
                d_km = haversine_km(lat, lon, v.latitude, v.longitude)
                if d_km <= 25.0:
                    seen_mmsi.add(str(v.mmsi))
                    nearby_ais.append(
                        {
                            "mmsi": v.mmsi,
                            "vessel_name": v.vessel_name,
                            "distance_km": round(d_km, 2),
                            "speed_knots": v.speed_knots,
                        }
                    )
        nearby_ais.sort(key=lambda x: x["distance_km"])

        for d in detections:
            if d.detection_id in target_det_ids:
                continue
            d_km = haversine_km(lat, lon, d.latitude, d.longitude)
            if d_km <= 25.0:
                nearby_sar.append(
                    {
                        "detection_id": d.detection_id,
                        "distance_km": round(d_km, 2),
                        "snr_sigma": d.snr_sigma,
                    }
                )
        nearby_sar.sort(key=lambda x: x["distance_km"])

        observations.append(
            f"Found {len(nearby_ais)} distinct nearby AIS vessel(s) and {len(nearby_sar)} nearby SAR radar candidate(s) within 25 km."
        )
        if nearby_ais:
            top_v = ", ".join(f"{x['mmsi']} ({x['distance_km']} km)" for x in nearby_ais[:3])
            observations.append(f"Closest AIS traffic: {top_v}.")
        else:
            gaps.append("No AIS vessels observed within 25 km of event coordinates (could reflect open sea or missing regional AIS).")

        gaps.append("Automated coastline/port polygon & EEZ PostGIS layers are not yet connected (planned schema); port/anchor context relies on AIS nav_status.")
        status = "completed"
        summary = f"Geospatial analysis at ({lat:.4f}, {lon:.4f}) in {basin}: {len(nearby_ais)} nearby AIS, {len(nearby_sar)} nearby SAR."

    finding = AgentFinding(
        agent_id="geospatial-analysis-agent",
        agent_name="Geospatial Analysis Agent",
        role="Coordinate, basin, and 25 km proximity context analyzer",
        status=status,
        summary=summary,
        key_observations=observations,
        data_gaps=gaps,
        evidence_refs=[],
        structured_data={"nearby_ais": nearby_ais[:8], "nearby_sar": nearby_sar[:8]},
    )
    return _append_step(
        state,
        step_order=4,
        workflow_state="EVIDENCE_COLLECTION",
        finding=finding,
        started_at=started,
        t0=t0,
    )


def evidence_verification_agent(state: InvestigationGraphState) -> dict[str, Any]:
    """Agent 5: Cross-checks all 4 specialist agent outputs, detects conflicts & gaps, prevents unsupported verdicts."""
    t0 = perf_counter()
    started = _utc_now()

    findings = state.get("agent_findings", [])
    primary = state.get("primary_anomaly")
    corr = state.get("correlation")
    sar_job = state.get("sar_job")
    batches = state.get("ais_batches", [])
    simulated_conflicts = state.get("simulated_conflicts", [])

    verified: list[str] = []
    unverified: list[str] = []
    missing: list[str] = []
    contradictions: list[str] = list(simulated_conflicts)

    for f in findings:
        verified.extend(f.key_observations)
        missing.extend(f.data_gaps)

    # Check cross-agent contradictions deterministically
    ais_f = next((f for f in findings if f.agent_id == "ais-investigation-agent"), None)
    sar_f = next((f for f in findings if f.agent_id == "sar-analysis-agent"), None)

    cov_mismatch = bool(ais_f and ais_f.structured_data.get("coverage_mismatch"))
    if cov_mismatch and primary and primary.category == "DARK_VESSEL_CANDIDATE":
        contradictions.append(
            "Dark-vessel hypothesis conflicts with AIS coverage check: AIS provider does not cover the SAR scene bounds."
        )
    if primary and primary.category == "SAR_AIS_INCONSISTENCY":
        contradictions.append(
            f"SAR-AIS correlation inconsistency recorded ({primary.anomaly_id}): {primary.explanation}"
        )
    if corr and corr.summary.stale_ais_vessels_excluded > 0 and corr.summary.ais_vessels_within_time_window == 0:
        contradictions.append(
            "Temporal freshness conflict: AIS batch contains only stale records relative to SAR acquisition."
        )
    if sar_f and sar_f.status == "completed" and ais_f and ais_f.status == "insufficient_data" and not cov_mismatch:
        unverified.append("Absence of AIS track history leaves transponder behavior prior to SAR acquisition unverified.")

    # Separate hypotheses/unverified possibilities explicitly
    if primary:
        if primary.category == "DARK_VESSEL_CANDIDATE":
            unverified.append(
                "Target could be a non-transmitting vessel, a small craft exempt from Class-A AIS, or marine/sea clutter — cannot establish intent or illicit activity from SAR alone."
            )
        elif primary.category == "AIS_GAP":
            unverified.append(
                "Transmission interruption may reflect VHF propagation shadow, receiver outage, or deliberate AIS switch-off."
            )
        elif primary.category in ("LOITERING", "UNUSUAL_STOP"):
            unverified.append(
                "Stationary or slow maneuver could reflect normal pilot boarding, weather shelter, bunkering, or fishing rather than suspicious activity."
            )
        else:
            unverified.append(
                f"{primary.category} trigger reflects a rule-based kinematic/sensor deviation requiring operator corroboration before enforcement action."
            )
    else:
        unverified.append("No definitive behavioral violation can be asserted without corroborated multi-sensor evidence.")

    # Deduplicate lists while preserving order
    verified = list(dict.fromkeys(verified))
    unverified = list(dict.fromkeys(unverified))
    missing = list(dict.fromkeys(missing))
    contradictions = list(dict.fromkeys(contradictions))

    # Determine evidence-grounded overall confidence and workflow status
    has_sar = bool(sar_job or (sar_f and sar_f.status == "completed"))
    has_ais = bool(ais_f and ais_f.structured_data.get("report_count", 0) > 0) or bool(
        corr and corr.coverage_compatible and corr.summary.ais_vessels_within_time_window > 0
    )
    has_anom = primary is not None or bool(state.get("related_anomalies"))

    score = int(has_sar) + int(has_ais) + int(has_anom) - (1 if contradictions else 0) - (1 if cov_mismatch else 0)
    if cov_mismatch or (not has_sar and not has_ais) or (not has_sar and primary and primary.category == "DARK_VESSEL_CANDIDATE"):
        final_status: InvestigationStatus = "INSUFFICIENT_EVIDENCE"
        overall_conf: ConfidenceLevel = "LOW"
    elif score >= 3 and not contradictions:
        final_status = "COMPLETED"
        overall_conf = "HIGH"
    elif score >= 2:
        final_status = "COMPLETED"
        overall_conf = "MEDIUM"
    else:
        final_status = "INSUFFICIENT_EVIDENCE" if (missing and not has_ais and not has_sar) else "COMPLETED"
        overall_conf = "LOW"

    requires_review = bool(
        contradictions
        or final_status == "INSUFFICIENT_EVIDENCE"
        or (primary and primary.severity == "HIGH")
        or cov_mismatch
    )

    conf_rationale = (
        f"OverallConfidence={overall_conf}: SAR_evidence={has_sar}, AIS_coverage_or_reports={has_ais}, "
        f"Phase6_anomaly={has_anom}, contradictions={len(contradictions)}, missing_gaps={len(missing)}."
    )

    ver_finding = AgentFinding(
        agent_id="evidence-verification-agent",
        agent_name="Evidence Verification Agent",
        role="Cross-agent consistency auditor & anti-hallucination gatekeeper",
        status="completed" if not contradictions else "partial",
        summary=(
            f"Verified {len(verified)} factual observation(s), flagged {len(contradictions)} contradiction(s) "
            f"and {len(missing)} missing evidence item(s); status={final_status}."
        ),
        key_observations=[
            f"Verified facts count: {len(verified)}",
            f"Contradictions detected: {len(contradictions)}",
            f"Missing evidence gaps noted: {len(missing)}",
        ],
        data_gaps=missing,
        evidence_refs=[a for a in ([primary.anomaly_id] if primary else [])],
        structured_data={
            "final_status": final_status,
            "overall_confidence": overall_conf,
            "requires_review": requires_review,
        },
    )
    out = _append_step(
        state,
        step_order=5,
        workflow_state="VERIFICATION",
        finding=ver_finding,
        started_at=started,
        t0=t0,
    )
    out.update(
        {
            "verified_observations": verified,
            "unverified_claims": unverified,
            "missing_evidence": missing,
            "contradictory_evidence": contradictions,
            "overall_confidence": overall_conf,
            "confidence_rationale": conf_rationale,
            "requires_review": requires_review,
            "final_status": final_status,
        }
    )
    return out


def investigation_report_agent(state: InvestigationGraphState) -> dict[str, Any]:
    """Agent 6: Produces plain-English investigation report using configured LLM or deterministic fallback."""
    t0 = perf_counter()
    started = _utc_now()

    primary = state.get("primary_anomaly")
    mmsi = state.get("target_mmsi")
    final_status = state.get("final_status", "COMPLETED")
    verified = state.get("verified_observations", [])
    unverified = state.get("unverified_claims", [])
    missing = state.get("missing_evidence", [])
    contradictions = state.get("contradictory_evidence", [])
    overall_conf = state.get("overall_confidence", "LOW")

    bundle = {
        "trigger_type": state.get("trigger_type"),
        "anomaly_id": primary.anomaly_id if primary else None,
        "anomaly_category": primary.category if primary else None,
        "anomaly_severity": primary.severity if primary else None,
        "mmsi": mmsi,
        "investigation_status": final_status,
        "overall_confidence": overall_conf,
        "verified_observations": verified[:10],
        "unverified_claims": unverified[:5],
        "missing_evidence": missing[:8],
        "contradictory_evidence": contradictions[:5],
    }

    llm_out, llm_provider_used, llm_note = synthesize_structured_report(bundle)

    if llm_out is not None:
        llm_status = "used"
        final_explanation = (
            f"{llm_out.final_explanation}\n\n"
            f"Why Flagged: {llm_out.why_flagged}\n"
            f"Supporting vs. Weakening Evidence: {llm_out.supporting_vs_weakening}"
        )
        next_steps = llm_out.recommended_next_steps
    else:
        llm_status = "unavailable_fallback"
        subject = (
            f"anomaly {primary.anomaly_id} ({primary.category}, severity={primary.severity})"
            if primary
            else (f"vessel MMSI {mmsi}" if mmsi else "selected SAR detection target")
        )
        lead = (
            f"Multi-agent investigation evaluated {subject} with overall confidence {overall_conf} "
            f"and verification outcome {final_status}. "
        )
        ver_part = (
            f"Verified Observations ({len(verified)}): " + "; ".join(verified[:4]) + ". "
            if verified
            else "No sensor observations could be independently verified. "
        )
        gap_part = (
            f"Missing Evidence ({len(missing)}): " + "; ".join(missing[:3]) + ". "
            if missing
            else ""
        )
        conf_part = (
            f"Contradictions Flagged ({len(contradictions)}): " + "; ".join(contradictions[:3]) + ". "
            if contradictions
            else ""
        )
        hyp_part = (
            "Unverified Hypotheses (Requires Human Review): " + "; ".join(unverified[:2])
            if unverified
            else ""
        )
        final_explanation = lead + ver_part + conf_part + gap_part + hyp_part

        next_steps = []
        if any("PROVIDER COVERAGE MISMATCH" in m or "does not cover" in m for m in missing + contradictions):
            next_steps.append("Acquire AIS telemetry from a provider covering this geographic basin (e.g. commercial satellite AIS via Global AIS Partner Gateway).")
        if any("historical" in m.lower() or "1 AIS snapshot" in m for m in missing):
            next_steps.append("Retrieve continuous multi-timestamp historical AIS tracks spanning +-6 hours around the event window.")
        if state.get("sar_job") is None:
            next_steps.append("Search and process an overlapping Sentinel-1 SAR scene via CDSE in Satellite Intelligence to check physical radar returns.")
        next_steps.append("Submit verified facts and raw SAR/AIS references for analyst sign-off before opening an operational enforcement case.")

    rep_finding = AgentFinding(
        agent_id="investigation-report-agent",
        agent_name="Investigation Report Agent",
        role="Structured evidence narrative & analyst recommendation synthesizer",
        status="completed",
        summary=f"Compiled final report ({llm_status}: {llm_provider_used}) with {len(next_steps)} next step(s).",
        key_observations=[
            f"Narrative synthesis mode: {llm_status} ({llm_provider_used})",
            f"Recommended next steps generated: {len(next_steps)}",
        ],
        data_gaps=[],
        evidence_refs=[primary.anomaly_id] if primary else [],
        structured_data={"llm_status": llm_status, "llm_provider_used": llm_provider_used},
    )
    out = _append_step(
        state,
        step_order=6,
        workflow_state=final_status,
        finding=rep_finding,
        started_at=started,
        t0=t0,
    )
    out.update(
        {
            "final_explanation": final_explanation,
            "recommended_next_steps": next_steps,
            "llm_provider_used": llm_provider_used,
            "llm_status": llm_status,
            "llm_note": llm_note,
        }
    )
    return out
