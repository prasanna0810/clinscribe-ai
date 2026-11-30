"""Clinical structuring & patient extraction using Ollama (Qwen2.5 Instruct).

All outputs are structured JSON validated with Pydantic. Errors are raised
transparently — never masked with simulated output.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field

import httpx
from pydantic import BaseModel, Field, ValidationError

from .text_utils import find_hedges


@dataclass
class StructuredResult:
    sections: dict[str, str]
    uncertain_statements: list[str] = field(default_factory=list)
    missing_information: list[str] = field(default_factory=list)
    engine: str = "ollama"
    model: str = ""
    simulated: bool = False


class StructuringError(RuntimeError):
    pass


class LLMReport(BaseModel):
    sections: dict[str, str] = Field(default_factory=dict)
    uncertain_statements: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)


class ExtractedPatient(BaseModel):
    name: str = ""
    age: int | None = None
    sex: str = ""
    dob: str = ""
    phone: str = ""
    referring_clinician: str = ""
    address: str = ""
    clinical_history: str = ""


SYSTEM_PROMPT = """You are a clinical documentation assistant for {department} reporting.
You convert a specialist's dictated transcript into a structured report. Rules:
- Use ONLY information present in the transcript. Never invent findings, measurements, grades, stages, margins or recommendations.
- Preserve negations, measurements, units, laterality, anatomical scope and uncertainty exactly.
- Keep the specialist's clinical wording; only reorganise sentences into sections and fix obvious grammar.
- Leave a section as an empty string if the transcript does not mention it.
- List every hedged/uncertain statement verbatim in uncertain_statements.
- List required section titles that are not covered in missing_information.
Return ONLY JSON of the form:
{{"sections": {{{keys}}}, "uncertain_statements": [], "missing_information": []}}"""

PATIENT_EXTRACT_PROMPT = """You extract patient registration fields from a spoken clinical registration transcript.
Rules:
- Extract ONLY information explicitly stated in the transcript.
- If a field is NOT mentioned, leave it as "" (or null for age). NEVER guess or invent any field.
- Normalize sex to "Male", "Female", or "Other" only if explicitly stated; otherwise "".
- Format dob as YYYY-MM-DD only if a full date of birth is stated; otherwise "".
- Put symptoms, complaints, or medical background into clinical_history.
Return ONLY JSON with keys:
{"name": "", "age": null, "sex": "", "dob": "", "phone": "", "referring_clinician": "", "address": "", "clinical_history": ""}"""


def _ollama_json(messages: list[dict], base_url: str, model: str, timeout: float) -> dict:
    payload = {
        "model": model,
        "format": "json",
        "stream": False,
        "keep_alive": "30m",
        "options": {"temperature": 0.0, "num_predict": 768, "num_ctx": 2048},
        "messages": messages,
    }
    try:
        resp = httpx.post(f"{base_url.rstrip('/')}/api/chat", json=payload, timeout=timeout)
    except httpx.HTTPError as exc:
        raise StructuringError(f"Could not reach Ollama at {base_url}: {exc.__class__.__name__}") from exc
    if resp.status_code == 404:
        raise StructuringError(f"Model '{model}' is not available in Ollama. Run: ollama pull {model}")
    if resp.status_code >= 400:
        raise StructuringError(f"Ollama returned HTTP {resp.status_code}")
    try:
        content = resp.json()["message"]["content"]
        return json.loads(content)
    except (KeyError, json.JSONDecodeError) as exc:
        raise StructuringError("The language model returned invalid JSON.") from exc


def ollama_structure(
    transcript: str,
    sections: list[dict],
    department: str,
    base_url: str,
    model: str,
    timeout: float = 120.0,
) -> StructuredResult:
    keys = ", ".join(f'"{s["key"]}": ""' for s in sections)
    section_guide = "\n".join(
        f'- {s["key"]}: {s["title"]}{" (required)" if s["required"] else ""}' for s in sections
    )
    raw = _ollama_json(
        [
            {"role": "system", "content": SYSTEM_PROMPT.format(department=department, keys=keys)},
            {"role": "user", "content": f"Sections:\n{section_guide}\n\nTranscript:\n{transcript}"},
        ],
        base_url=base_url,
        model=model,
        timeout=timeout,
    )
    try:
        parsed = LLMReport.model_validate(raw)
    except ValidationError as exc:
        raise StructuringError("The language model output failed schema validation.") from exc

    valid_keys = {s["key"] for s in sections}
    clean = {k: (parsed.sections.get(k) or "").strip() for k in valid_keys}
    by_key = {s["key"]: s for s in sections}
    missing = parsed.missing_information or [
        by_key[k]["title"] for k in valid_keys if by_key[k]["required"] and not clean[k]
    ]
    uncertain = list(dict.fromkeys([*parsed.uncertain_statements, *find_hedges(transcript)]))
    return StructuredResult(
        sections=clean,
        uncertain_statements=uncertain,
        missing_information=missing,
        engine="ollama",
        model=model,
        simulated=False,
    )


def ollama_extract_patient(
    transcript: str,
    base_url: str,
    model: str,
    timeout: float = 120.0,
) -> dict:
    raw = _ollama_json(
        [
            {"role": "system", "content": PATIENT_EXTRACT_PROMPT},
            {"role": "user", "content": f"Transcript:\n{transcript}"},
        ],
        base_url=base_url,
        model=model,
        timeout=timeout,
    )
    # Coerce string age if the LLM returns e.g. "54" or ""
    if isinstance(raw.get("age"), str):
        digits = "".join(ch for ch in raw["age"] if ch.isdigit())
        raw["age"] = int(digits) if digits else None
    try:
        parsed = ExtractedPatient.model_validate(raw)
    except ValidationError as exc:
        raise StructuringError("Patient extraction output failed schema validation.") from exc

    data = parsed.model_dump()
    if data["sex"]:
        s = data["sex"].strip().capitalize()
        data["sex"] = s if s in {"Male", "Female", "Other"} else ""
    if data["age"] is not None and not (0 <= data["age"] <= 125):
        data["age"] = None
    return data
