"""Transcript -> structured report.

Two engines:
* ``rule``   - deterministic, offline sentence router used in Demo Mode. It
               never rewrites wording: every sentence is copied verbatim into
               the best matching section. It is labelled as simulated (not AI).
* ``ollama`` - real LLM inference (Qwen2.5 Instruct by default) returning JSON
               validated with Pydantic. Errors are raised, never masked.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

import httpx
from pydantic import BaseModel, Field, ValidationError

from .text_utils import find_hedges, split_sentences

HEADER_PUNCT = re.compile(r"^\s*[:,\-–—.]\s*")


@dataclass
class StructuredResult:
    sections: dict[str, str]
    uncertain_statements: list[str] = field(default_factory=list)
    missing_information: list[str] = field(default_factory=list)
    engine: str = "rule-based"
    model: str = ""
    simulated: bool = True


class StructuringError(RuntimeError):
    pass


def _detect_header(sentence: str, sections: list[dict]) -> tuple[str | None, str]:
    """If the sentence starts with a spoken section header, return (key, remainder)."""
    lowered = sentence.lower().strip()
    best: tuple[int, str, str] | None = None
    for sec in sections:
        for alias in sec.get("aliases", []):
            alias = alias.lower()
            if not lowered.startswith(alias):
                continue
            rest = sentence.strip()[len(alias):]
            # a header must be followed by punctuation or be the whole sentence
            if rest.strip() in {"", ".", ":"} or HEADER_PUNCT.match(rest):
                if best is None or len(alias) > best[0]:
                    best = (len(alias), sec["key"], HEADER_PUNCT.sub("", rest, count=1).strip())
    if best:
        return best[1], best[2]
    return None, sentence


def _keyword_score(sentence: str, sec: dict) -> int:
    lowered = f" {sentence.lower()} "
    return sum(1 for kw in sec.get("keywords", []) if kw.lower() in lowered)


def _classify(sentence: str, sections: list[dict]) -> str:
    candidates = [s for s in sections if s["group"] != "synoptic"]
    scored = [(_keyword_score(sentence, s), s) for s in candidates]
    scored = [x for x in scored if x[0] > 0]
    if scored:
        top = max(score for score, _ in scored)
        best = [s for score, s in scored if score == top]
        # prefer findings sections on ties so findings are not lost in header sections
        best.sort(key=lambda s: 0 if s["group"] == "findings" else 1)
        return best[0]["key"]
    findings = [s for s in candidates if s["key"] == "other_findings"] or [s for s in candidates if s["group"] == "findings"]
    return findings[0]["key"] if findings else candidates[0]["key"]


def rule_structure(transcript: str, sections: list[dict]) -> StructuredResult:
    by_key = {s["key"]: s for s in sections}
    buckets: dict[str, list[str]] = {s["key"]: [] for s in sections}
    current: str | None = None
    for sentence in split_sentences(transcript):
        header, remainder = _detect_header(sentence, sections)
        if header:
            if header == "other_findings" and not remainder:
                current = None
                continue
            current = header if by_key[header]["sticky"] else None
            if remainder:
                if not remainder.endswith((".", "?", "!")):
                    remainder += "."
                target = header
                if header == "other_findings":  # generic "Findings:" header -> route by content
                    target = _classify(remainder, sections)
                buckets[target].append(remainder[0].upper() + remainder[1:])
            continue
        target = current or _classify(sentence, sections)
        buckets[target].append(sentence)

    result = {k: " ".join(v).strip() for k, v in buckets.items()}
    missing = [by_key[k]["title"] for k, v in result.items() if by_key[k]["required"] and not v]
    return StructuredResult(
        sections=result,
        uncertain_statements=find_hedges(transcript),
        missing_information=missing,
        engine="rule-based demo structurer",
        model="deterministic",
        simulated=True,
    )


class LLMReport(BaseModel):
    sections: dict[str, str] = Field(default_factory=dict)
    uncertain_statements: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)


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


def ollama_structure(transcript: str, sections: list[dict], department: str, base_url: str, model: str,
                     timeout: float = 120.0) -> StructuredResult:
    keys = ", ".join(f'"{s["key"]}": ""' for s in sections)
    section_guide = "\n".join(
        f'- {s["key"]}: {s["title"]}{" (required)" if s["required"] else ""}' for s in sections
    )
    payload = {
        "model": model,
        "format": "json",
        "stream": False,
        "options": {"temperature": 0.0},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT.format(department=department, keys=keys)},
            {"role": "user", "content": f"Sections:\n{section_guide}\n\nTranscript:\n{transcript}"},
        ],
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
        parsed = LLMReport.model_validate(json.loads(content))
    except (KeyError, json.JSONDecodeError, ValidationError) as exc:
        raise StructuringError("The language model returned output that failed schema validation.") from exc

    valid_keys = {s["key"] for s in sections}
    clean = {k: (parsed.sections.get(k) or "").strip() for k in valid_keys}
    by_key = {s["key"]: s for s in sections}
    missing = parsed.missing_information or [by_key[k]["title"] for k in valid_keys if by_key[k]["required"] and not clean[k]]
    # Deterministic hedge detection supplements the model's own list
    uncertain = list(dict.fromkeys([*parsed.uncertain_statements, *find_hedges(transcript)]))
    return StructuredResult(sections=clean, uncertain_statements=uncertain, missing_information=missing,
                            engine="ollama", model=model, simulated=False)
