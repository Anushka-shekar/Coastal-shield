import json
from typing import Any, Optional

import httpx
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.schemas.ai_investigation import LlmProviderStatus


class LlmStructuredReportOutput(BaseModel):
    """Strict structured narrative schema validated when an external LLM is used."""

    final_explanation: str = Field(..., min_length=20)
    why_flagged: str = Field(..., min_length=10)
    supporting_vs_weakening: str = Field(..., min_length=10)
    recommended_next_steps: list[str] = Field(default_factory=list)


def resolve_llm_provider_status() -> LlmProviderStatus:
    """Resolve active LLM configuration from environment variables without exposing secrets."""
    s = get_settings()
    choice = s.llm_provider.strip().lower()

    if choice == "none":
        return LlmProviderStatus(
            configured=False,
            provider="none",
            model=None,
            status="unavailable",
            note="LLM narrative enhancement disabled (LLM_PROVIDER=none). Deterministic evidence synthesis active.",
        )

    if choice in ("auto", "openai") and s.openai_api_key.strip():
        return LlmProviderStatus(
            configured=True,
            provider="openai-compatible",
            model=s.openai_model,
            status="ready",
            note=f"OpenAI-compatible endpoint configured ({s.openai_model}).",
        )

    if choice in ("auto", "gemini") and s.gemini_api_key.strip():
        return LlmProviderStatus(
            configured=True,
            provider="gemini",
            model=s.gemini_model,
            status="ready",
            note=f"Google Gemini REST endpoint configured ({s.gemini_model}).",
        )

    if choice in ("auto", "ollama") and s.ollama_base_url.strip():
        return LlmProviderStatus(
            configured=True,
            provider="ollama",
            model=s.ollama_model,
            status="ready",
            note=f"Local Ollama endpoint configured ({s.ollama_model}).",
        )

    return LlmProviderStatus(
        configured=False,
        provider="deterministic-fallback",
        model=None,
        status="unavailable",
        note=(
            "No LLM credentials configured (set OPENAI_API_KEY, GEMINI_API_KEY, or OLLAMA_BASE_URL in backend/.env). "
            "Using deterministic evidence-grounded report synthesis."
        ),
    )


def _strip_json_fences(raw_text: str) -> str:
    txt = raw_text.strip()
    if txt.startswith("```"):
        lines = txt.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        txt = "\n".join(lines).strip()
    return txt


def synthesize_structured_report(
    evidence_bundle: dict[str, Any],
) -> tuple[Optional[LlmStructuredReportOutput], str, str]:
    """
    Attempt structured narrative generation via configured OpenAI-compatible, Gemini, or Ollama API.
    Returns (structured_output_or_none, provider_label, status_note).
    Never invents evidence or fails silently when provider is unavailable.
    """
    status = resolve_llm_provider_status()
    if not status.configured:
        return None, status.provider, status.note

    s = get_settings()
    system_prompt = (
        "You are CoastalShield AI's Investigation Report Agent. Produce an objective, plain-English "
        "maritime intelligence investigation explanation STRICTLY grounded in the supplied JSON evidence. "
        "Rules: (1) Reference ONLY actual observed IDs, timestamps, coordinates, and sensor findings present "
        "in the JSON. (2) Clearly distinguish verified observations from unverified hypotheses. "
        "(3) Explicitly state all missing or contradictory evidence. (4) NEVER invent satellite scenes, AIS pings, "
        "vessel identities, or illegal-activity verdicts. Respond with pure JSON matching keys: "
        "final_explanation (string), why_flagged (string), supporting_vs_weakening (string), "
        "recommended_next_steps (array of strings)."
    )
    user_payload = json.dumps(evidence_bundle, indent=2)

    try:
        with httpx.Client(timeout=s.llm_timeout_seconds) as client:
            if status.provider == "openai-compatible":
                url = f"{s.openai_base_url.rstrip('/')}/chat/completions"
                resp = client.post(
                    url,
                    headers={
                        "Authorization": f"Bearer {s.openai_api_key.strip()}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": s.openai_model,
                        "temperature": 0.1,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_payload},
                        ],
                    },
                )
                resp.raise_for_status()
                raw = resp.json()["choices"][0]["message"]["content"]
            elif status.provider == "gemini":
                base = s.gemini_base_url.rstrip("/")
                url = f"{base}/models/{s.gemini_model}:generateContent"
                resp = client.post(
                    url,
                    params={"key": s.gemini_api_key.strip()},
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
                        "generationConfig": {
                            "temperature": 0.1,
                            "responseMimeType": "application/json",
                        },
                    },
                )
                resp.raise_for_status()
                raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
            elif status.provider == "ollama":
                url = f"{s.ollama_base_url.rstrip('/')}/api/chat"
                resp = client.post(
                    url,
                    json={
                        "model": s.ollama_model,
                        "stream": False,
                        "format": "json",
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_payload},
                        ],
                    },
                )
                resp.raise_for_status()
                raw = resp.json()["message"]["content"]
            else:
                return None, "deterministic-fallback", "Unsupported LLM provider selector."

        parsed = LlmStructuredReportOutput.model_validate_json(_strip_json_fences(raw))
        return (
            parsed,
            f"{status.provider}:{status.model}",
            f"Structured report narrative synthesized via {status.provider} ({status.model}) from verified evidence.",
        )
    except Exception as exc:
        return (
            None,
            f"{status.provider}-fallback",
            f"Configured LLM ({status.provider}) unavailable ({exc.__class__.__name__}); used deterministic evidence fallback.",
        )
