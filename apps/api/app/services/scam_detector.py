import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

# Malayalam Unicode range: \u0D00-\u0D7F
MALAYALAM_UNICODE_PATTERN = re.compile(r"[\u0D00-\u0D7F]")
URL_REGEX = re.compile(r"https?://[^\s]+|bit\.ly/[^\s]+|tinyurl\.com/[^\s]+|t\.me/[^\s]+|wa\.me/[^\s]+|\.apk\b")

_RULES_FILE = Path(__file__).resolve().parent / "scam_rules" / "rules_v1_1_0.json"


@lru_cache(maxsize=1)
def load_scam_rules(path: Path = _RULES_FILE) -> dict[str, Any]:
    """Load versioned EN/ML/Manglish scam rules from JSON data file."""
    return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]


_LOADED = load_scam_rules()
RULES_VERSION: str = str(_LOADED["rules_version"])
MANGLISH_MARKERS: list[str] = list(_LOADED["manglish_markers"])
INDICATORS: dict[str, dict[str, Any]] = dict(_LOADED["indicators"])


def detect_language(text: str) -> str:
    """Identify if the text is Malayalam, Manglish, or English."""
    if MALAYALAM_UNICODE_PATTERN.search(text):
        return "ml"

    text_lower = text.lower()
    manglish_hits = sum(1 for marker in MANGLISH_MARKERS if marker in text_lower)
    if manglish_hits >= 2:
        return "manglish"

    return "en"


def analyze_scam_message(message: str) -> dict[str, Any]:
    """Run baseline rule-based scam detection across English, Malayalam, and Manglish."""
    if not message or not message.strip():
        return {
            "rules_version": RULES_VERSION,
            "language": "en",
            "risk_score": 0.0,
            "risk_tier": "SAFE",
            "is_scam": False,
            "detected_indicators": [],
            "summary": "Empty message provided.",
            "recommendations": ["No content to analyze."],
        }

    lang = detect_language(message)
    msg_lower = message.lower()

    detected_indicators: list[dict[str, Any]] = []
    total_score = 0

    for key, rule in INDICATORS.items():
        kw_list = rule.get(lang, []) + rule.get("en", [])
        found_keywords = [kw for kw in set(kw_list) if kw in msg_lower]
        if key == "credential_harvesting" and any(
            neg in msg_lower
            for neg in ("never share otp", "do not share otp", "don't share otp", "never share your otp")
        ):
            found_keywords = [kw for kw in found_keywords if "otp" not in kw]
        if found_keywords:
            weight = int(rule["weight"])
            total_score += weight
            detected_indicators.append(
                {
                    "category": key,
                    "weight": weight,
                    "matched_patterns": found_keywords[:3],
                    "explanation": rule["explanation"],
                }
            )

    link_matches = URL_REGEX.findall(message)
    if link_matches:
        link_weight = 25
        total_score += link_weight
        detected_indicators.append(
            {
                "category": "suspicious_links",
                "weight": link_weight,
                "matched_patterns": link_matches[:3],
                "explanation": (
                    "Contains links or file attachments designed to route you to phishing sites or malicious APKs."
                ),
            }
        )

    risk_score = min(total_score, 100)

    if risk_score >= 60:
        risk_tier = "CRITICAL" if risk_score >= 80 else "HIGH"
        is_scam = True
        summary = f"This message exhibits strong characteristics of a financial scam ({risk_tier} RISK)."
        recommendations = [
            "DO NOT click any links, open attachments, or download APK files.",
            "DO NOT share your OTP, UPI PIN, or bank credentials with anyone.",
            "Block the sender and report the message to 1930 or cybercrime.gov.in.",
            "Verify your account status directly via your bank's official mobile application.",
        ]
    elif risk_score >= 35:
        risk_tier = "MEDIUM"
        is_scam = True
        summary = "This message contains suspicious urgency or requests. Proceed with extreme caution."
        recommendations = [
            "Do not click links or call numbers provided inside the message.",
            "Contact your bank or service provider through their verified customer support number.",
        ]
    elif risk_score >= 15:
        risk_tier = "LOW"
        is_scam = False
        summary = "Minor suspicious elements detected, but no explicit credential theft patterns found."
        recommendations = [
            "Review sender details carefully before taking any financial action.",
        ]
    else:
        risk_tier = "SAFE"
        is_scam = False
        summary = "No obvious scam or phishing patterns detected in this message."
        recommendations = [
            "Message appears normal. Always follow standard security hygiene.",
        ]

    return {
        "rules_version": RULES_VERSION,
        "language": lang,
        "risk_score": float(risk_score),
        "risk_tier": risk_tier,
        "is_scam": is_scam,
        "detected_indicators": detected_indicators,
        "summary": summary,
        "recommendations": recommendations,
    }
