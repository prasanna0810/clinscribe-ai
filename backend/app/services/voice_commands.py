"""Controlled voice command parser.

Maps recognised phrases to an allow-list of navigation / UI actions. It never
executes database mutations; sensitive intents only return a request for
explicit, authorised confirmation in the UI.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass

FILLER = re.compile(r"\b(please|can you|could you|would you|kindly|hey clinscribe|clinscribe|the|me|to|go|now|a|an)\b")


@dataclass
class VoiceAction:
    action: str  # navigate | search | ui_event | confirm | blocked | unknown
    label: str
    path: str = ""
    query: str = ""
    event: str = ""
    requires_confirmation: bool = False
    message: str = ""

    def to_dict(self) -> dict:
        return asdict(self)


NAVIGATION: list[tuple[tuple[str, ...], str, str]] = [
    (("welcome", "landing", "landing page", "how it works", "guide"), "/welcome", "How It Works"),
    (("dashboard", "home", "overview"), "/", "Dashboard"),
    (("patient registry", "registry", "patients", "patient list"), "/patients", "Patient Registry"),
    (("pending", "pending reports", "pending reviews", "approvals", "awaiting review"), "/reports?tab=pending", "Pending approvals"),
    (("archive", "report archive", "finalized reports", "completed reports"), "/reports?tab=archive", "Report archive"),
    (("reports", "approval"), "/reports", "Approval & Reports"),
    (("analytics", "statistics", "performance", "metrics"), "/analytics", "Analytics"),
    (("ai configuration", "ai settings", "model configuration", "ai model", "system status"), "/settings?tab=ai", "AI configuration"),
    (("user management", "users"), "/settings?tab=users", "User management"),
    (("settings", "preferences"), "/settings", "Settings"),
    (("radiology", "radiology reporting", "radiology worklist"), "/studio?dept=radiology", "Radiology reporting"),
    (("pathology", "pathology reporting", "pathology worklist"), "/studio?dept=pathology", "Pathology reporting"),
    (("reporting studio", "studio", "worklist"), "/studio", "Reporting Studio"),
    (("report review", "review report"), "/reports?tab=pending", "Report review"),
]

UI_EVENTS: list[tuple[tuple[str, ...], str, str]] = [
    (("save report", "save draft", "save"), "save-report", "Save current draft"),
    (("export pdf", "download pdf", "generate pdf", "print report"), "export-pdf", "Generate PDF"),
    (("structure report", "generate report", "structure"), "structure-report", "Structure report"),
    (("validate", "run validation", "check report"), "validate-report", "Run validation"),
    (("submit for review", "send for review", "submit report"), "submit-report", "Submit for review"),
    (("start dictation", "start recording", "begin dictation"), "start-dictation", "Start dictation"),
    (("new patient", "register patient", "add patient"), "new-patient", "Register new patient"),
    (("create new case", "new case", "create case", "new examination"), "new-case", "Create new case"),
]

SENSITIVE: list[tuple[tuple[str, ...], str]] = [
    (("approve report", "approve", "sign report", "finalize report", "finalise report", "sign off"), "approve-report"),
]

BLOCKED = ("delete", "remove patient", "erase", "drop", "change patient name", "change patient identity", "merge patient")


def _normalise(text: str) -> str:
    t = text.lower().strip()
    t = re.sub(r"[^\w\s-]", " ", t)
    t = FILLER.sub(" ", t)
    t = re.sub(r"\b(open|show|navigate|take|display|view|switch)\b", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def parse_command(text: str) -> VoiceAction:
    raw = (text or "").strip()
    lowered = raw.lower()
    if not raw:
        return VoiceAction("unknown", "No command heard", message="Nothing was recognised. Try again or type the command.")

    if any(b in lowered for b in BLOCKED):
        return VoiceAction("blocked", "Not permitted by voice",
                           message="Deletion and patient identity changes cannot be performed by voice. Use the manual controls, which require confirmation.")

    search = re.search(r"\b(?:search|find|look up|lookup)\s+(?:for\s+)?(?:patient|case|report)?\s*(?:number|id|no)?\s*(.+)$", lowered)
    if search and search.group(1).strip():
        query = search.group(1).strip().rstrip(".")
        target = "/reports?tab=archive" if re.search(r"\b(report|archive)\b", lowered[: search.start(1)]) else "/patients"
        return VoiceAction("search", f"Search '{query}'", path=target, query=query)

    for phrases, intent in SENSITIVE:
        if any(re.search(rf"\b{re.escape(p)}\b", lowered) for p in phrases):
            return VoiceAction("confirm", "Approval requested", event=intent, requires_confirmation=True,
                               message="Approval requires explicit confirmation by an authorised specialist on the approval screen.")

    norm = _normalise(raw)
    for phrases, event, label in UI_EVENTS:
        if any(re.search(rf"\b{re.escape(p)}\b", norm) or re.search(rf"\b{re.escape(p)}\b", lowered) for p in phrases):
            return VoiceAction("ui_event", label, event=event)

    best: tuple[int, str, str] | None = None
    for phrases, path, label in NAVIGATION:
        for p in phrases:
            if re.search(rf"\b{re.escape(p)}\b", norm) and (best is None or len(p) > best[0]):
                best = (len(p), path, label)
    if best:
        return VoiceAction("navigate", f"Open {best[2]}", path=best[1])

    return VoiceAction("unknown", "Command not recognised",
                       message=f"'{raw}' is not a supported command. Say e.g. 'open patient registry' or 'show pending reports'.")


SUPPORTED_EXAMPLES = [
    "Go to dashboard", "Open patient registry", "Search patient 1024", "Create new case", "Open radiology",
    "Open pathology", "Save report", "Show pending reports", "Export PDF", "Open report archive", "Show analytics",
    "Go to settings", "Structure report", "Approve report",
]
