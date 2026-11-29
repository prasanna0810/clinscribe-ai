"""Shared deterministic text utilities used by structuring and validation."""
from __future__ import annotations

import re

SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\[(])|\n+")

HEDGE_PATTERNS = [
    r"\bpossibl[ey]\b", r"\bprobabl[ey]\b", r"\blikely\b", r"\bsuggestive of\b", r"\bcannot be (?:excluded|ruled out)\b",
    r"\bcan ?not be (?:excluded|ruled out)\b", r"\bquery\b", r"\?", r"\bappears? to\b", r"\bmay represent\b",
    r"\bsuspicious (?:for|of)\b", r"\bequivocal\b", r"\bindeterminate\b", r"\[inaudible\]", r"\bunclear\b",
    r"\bversus\b", r"\bvs\.?\b", r"\bdoubtful\b", r"\bquestionable\b",
]
HEDGE_RE = re.compile("|".join(HEDGE_PATTERNS), re.IGNORECASE)
INAUDIBLE_RE = re.compile(r"\[(?:inaudible|unclear|\?+)\]|\.\.\.", re.IGNORECASE)

UNIT_ALIASES = {
    "cm": "cm", "cms": "cm", "centimetre": "cm", "centimetres": "cm", "centimeter": "cm", "centimeters": "cm",
    "mm": "mm", "mms": "mm", "millimetre": "mm", "millimetres": "mm", "millimeter": "mm", "millimeters": "mm",
    "ml": "ml", "cc": "ml", "hu": "HU",
}
MEASURE_RE = re.compile(
    r"(\d+(?:\.\d+)?)(?:\s*(?:x|by|\*)\s*\d+(?:\.\d+)?)*\s*(cms?|centimet(?:re|er)s?|mms?|millimet(?:re|er)s?|ml|cc|hu)\b",
    re.IGNORECASE,
)
SIDE_RE = re.compile(r"\b(right|left|bilateral)\s+((?:upper|middle|lower|frontal|parietal|temporal|occipital|paracentral)?\s*[a-z]+)",
                     re.IGNORECASE)
WORD_RE = re.compile(r"[a-z0-9]+(?:\.[0-9]+)?", re.IGNORECASE)

STOPWORDS = {
    "the", "a", "an", "of", "in", "is", "are", "and", "with", "to", "at", "on", "for", "by", "as", "be", "there",
    "seen", "noted", "which", "this", "that", "measuring", "measures",
}


def split_sentences(text: str) -> list[str]:
    text = (text or "").strip()
    if not text:
        return []
    parts = SENTENCE_SPLIT.split(text)
    return [p.strip() for p in parts if p and p.strip()]


def find_hedges(text: str) -> list[str]:
    """Return sentences containing uncertainty markers (verbatim)."""
    return [s for s in split_sentences(text) if HEDGE_RE.search(s)]


def measurements(text: str) -> set[tuple[float, str]]:
    found: set[tuple[float, str]] = set()
    for match in MEASURE_RE.finditer(text or ""):
        unit = UNIT_ALIASES.get(match.group(2).lower(), match.group(2).lower())
        value = float(match.group(1))
        if unit == "mm":  # normalise to cm for comparison
            value, unit = round(value / 10, 3), "cm"
        found.add((value, unit))
    return found


def unit_styles(text: str) -> set[str]:
    return {m.group(2).lower() for m in MEASURE_RE.finditer(text or "")}


ANATOMY_NORMALISE = {
    "lobe": "lobe", "lung": "lung", "kidney": "kidney", "breast": "breast", "lobes": "lobe", "lungs": "lung",
}


def lateral_mentions(text: str) -> set[tuple[str, str]]:
    """Return (side, anatomy-phrase) pairs, e.g. ('right', 'upper lobe')."""
    out: set[tuple[str, str]] = set()
    for m in SIDE_RE.finditer(text or ""):
        side = m.group(1).lower()
        anatomy = re.sub(r"\s+", " ", m.group(2).lower()).strip()
        out.add((side, anatomy))
    return out


def tokens(text: str) -> set[str]:
    return {w.lower() for w in WORD_RE.findall(text or "") if w.lower() not in STOPWORDS}


def support_ratio(sentence: str, source: str) -> float:
    """Fraction of meaningful tokens in `sentence` that also occur in `source`."""
    sent = tokens(sentence)
    if not sent:
        return 1.0
    src = tokens(source)
    return len(sent & src) / len(sent)
