"""Deterministic clinical report validation engine.

Independent of any language model. It flags potential problems for the
specialist; it does NOT guarantee clinical correctness.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

from .text_utils import (
    HEDGE_RE,
    INAUDIBLE_RE,
    lateral_mentions,
    measurements,
    split_sentences,
    support_ratio,
    unit_styles,
)

MALIGNANCY_RE = re.compile(r"\b(carcinoma|malignan\w*|adenocarcinoma|lymphoma|sarcoma|melanoma|metasta\w*)\b", re.IGNORECASE)
NEGATED_FINDINGS = [
    "pleural effusion", "pneumothorax", "haemorrhage", "hemorrhage", "midline shift", "hydronephrosis", "fracture",
    "lymphadenopathy", "mass effect", "free fluid", "malignancy", "dysplasia", "pericardial effusion", "calculi",
    "consolidation", "diffusion restriction", "infarct",
]
INFORMAL_TERMS = {
    "mets": "metastases", "lap": "lymphadenopathy", "b/l": "bilateral", "s/o": "suggestive of", "r/o": "rule out",
    "ca ": "carcinoma", "w/o": "without", "approx": "approximately", "abt": "about",
}


@dataclass
class Finding:
    code: str
    severity: str  # info | warning | critical
    message: str
    section_key: str = ""
    suggestion: str = ""

    @property
    def fingerprint(self) -> str:
        return hashlib.sha1(f"{self.code}|{self.section_key}|{self.message}".encode()).hexdigest()[:16]


def _group_text(sections: list[dict], group: str) -> str:
    return " ".join(s.get("content", "") for s in sections if s.get("group") == group).strip()


def validate_report(sections: list[dict], department: str, transcript: str = "") -> list[Finding]:
    """`sections`: list of dicts with key, title, group, required, content, source."""
    out: list[Finding] = []
    findings_text = _group_text(sections, "findings")
    impression_text = _group_text(sections, "impression")
    impression_label = "Diagnosis" if department == "pathology" else "Impression"

    # 1. Required / empty sections
    for s in sections:
        if s.get("required") and not s.get("content", "").strip():
            severity = "critical" if s.get("group") in {"impression", "findings"} else "warning"
            out.append(Finding("missing_required", severity, f"Required section '{s['title']}' is empty.", s["key"],
                               "Dictate or type this section. The system will not infer missing content."))
    if not findings_text:
        out.append(Finding("empty_findings", "critical", "No findings have been documented.", "",
                           "Findings must be documented before approval."))

    # 2. Laterality conflicts between findings and impression
    f_sides = lateral_mentions(findings_text)
    i_sides = lateral_mentions(impression_text)
    impression_key = next((s["key"] for s in sections if s.get("group") == "impression"), "")
    for side, anatomy in i_sides:
        if side == "bilateral":
            continue
        other = "left" if side == "right" else "right"
        if (other, anatomy) in f_sides and (side, anatomy) not in f_sides:
            out.append(Finding("laterality_conflict", "critical",
                               f"{impression_label} states '{side} {anatomy}' but findings describe '{other} {anatomy}'.",
                               impression_key, f"Confirm the correct side and correct the {impression_label.lower()}."))
    # laterality conflict within the whole report for the same structure in one sentence pair
    for s in sections:
        sides = lateral_mentions(s.get("content", ""))
        for side, anatomy in sides:
            if side == "right" and ("left", anatomy) in sides and s.get("group") == "impression":
                out.append(Finding("laterality_mixed", "warning",
                                   f"Both left and right '{anatomy}' are referenced in {s['title']}.", s["key"],
                                   "Verify laterality is intentional."))

    # 3. Measurements in impression not present in findings
    f_meas = measurements(findings_text)
    for value, unit in sorted(measurements(impression_text)):
        if f_meas and (value, unit) not in f_meas:
            out.append(Finding("measurement_conflict", "warning",
                               f"Measurement {value:g} {unit} in the {impression_label.lower()} does not match any measurement in the findings.",
                               impression_key, "Check that measurements are consistent across sections."))

    # 4. Negation contradictions: findings say "no X", impression asserts X
    f_low, i_low = findings_text.lower(), impression_text.lower()
    for term in NEGATED_FINDINGS:
        negated = re.search(rf"\bno (?:evidence of |obvious |significant )?(?:[a-z]+ )?{term}", f_low)
        if negated and term in i_low:
            asserted = [sent for sent in split_sentences(impression_text) if term in sent.lower()
                        and not re.search(rf"\b(no|without|not|negative for)\b[^.]*{term}", sent.lower())]
            if asserted:
                out.append(Finding("negation_conflict", "critical",
                                   f"Findings state no {term}, but the {impression_label.lower()} mentions {term}.",
                                   impression_key, "Resolve the contradiction between findings and impression."))

    # 5. Ambiguous / uncertain statements and inaudible segments
    for s in sections:
        for sent in split_sentences(s.get("content", "")):
            if INAUDIBLE_RE.search(sent):
                out.append(Finding("inaudible_segment", "critical", f"Unresolved inaudible segment: \"{sent}\"", s["key"],
                                   "Replay audio or re-dictate this statement."))
            elif HEDGE_RE.search(sent):
                out.append(Finding("uncertain_statement", "info", f"Uncertain statement preserved as dictated: \"{sent}\"",
                                   s["key"], "Confirm the uncertainty is intended. The system does not convert uncertainty to certainty."))

    # 6. Terminology and unit consistency
    styles = set()
    for s in sections:
        styles |= unit_styles(s.get("content", ""))
    cm_styles = {u for u in styles if u.startswith(("cm", "centimet"))}
    if len(cm_styles) > 1:
        out.append(Finding("unit_style", "info", f"Mixed unit styles used: {', '.join(sorted(cm_styles))}.", "",
                           "Use a consistent unit style (e.g. 'cm')."))
    for s in sections:
        low = f" {s.get('content', '').lower()} "
        for term, preferred in INFORMAL_TERMS.items():
            if f" {term}" in low:
                out.append(Finding("informal_term", "info", f"Informal abbreviation '{term.strip()}' in {s['title']}.", s["key"],
                                   f"Consider '{preferred}'."))

    # 7. Pathology synoptic completeness for malignant diagnoses (never inferred)
    if department == "pathology" and MALIGNANCY_RE.search(impression_text):
        for s in sections:
            if s.get("group") == "synoptic" and not s.get("content", "").strip():
                out.append(Finding("synoptic_missing", "warning",
                                   f"Malignant diagnosis: synoptic field '{s['title']}' not documented.", s["key"],
                                   "Document if assessed. ClinScribe will not infer grading, staging or margins."))

    # 8. Unsupported additions in machine-structured content
    if transcript.strip():
        for s in sections:
            if s.get("source") not in {"ai_structured", "rule_structured"}:
                continue
            for sent in split_sentences(s.get("content", "")):
                if support_ratio(sent, transcript) < 0.6:
                    out.append(Finding("unsupported_addition", "warning",
                                       f"Possibly unsupported content not found in transcript: \"{sent}\"", s["key"],
                                       "Verify this statement was actually dictated."))

    # 9. Impression without findings support (impression present but no findings sections reference)
    if impression_text and not findings_text:
        out.append(Finding("impression_without_findings", "warning",
                           f"{impression_label} is documented without supporting findings.", impression_key))

    # de-duplicate
    seen: set[str] = set()
    unique = []
    for f in out:
        if f.fingerprint not in seen:
            seen.add(f.fingerprint)
            unique.append(f)
    return unique
