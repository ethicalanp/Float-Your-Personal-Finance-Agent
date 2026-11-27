import re
import unicodedata
from typing import Literal
from urllib.parse import parse_qs, urlparse

from pydantic import BaseModel, Field

from app.services.verified_contacts import VERIFIED_DIRECTORY

MAX_INPUT_LENGTH = 4096

SHORTENER_DOMAINS = frozenset({
    "bit.ly",
    "tinyurl.com",
    "t.co",
    "goo.gl",
    "rb.gy",
    "cutt.ly",
    "is.gd",
    "ow.ly",
    "shorturl.at",
    "tiny.cc",
    "rebrand.ly",
    "short.io",
})

SUSPICIOUS_TLDS = frozenset({
    "xyz",
    "top",
    "click",
    "tk",
    "ml",
    "ga",
    "cf",
    "gq",
    "zip",
    "mov",
    "loan",
    "buzz",
    "work",
    "cam",
    "icu",
    "club",
})

VERIFIED_HOST_ALLOWLIST = frozenset({
    "cybercrime.gov.in",
    "bank.sbi",
    "sbi.co.in",
    "hdfcbank.com",
    "icicibank.com",
    "axisbank.com",
    "kotak.com",
    "rbi.org.in",
    "npci.org.in",
    "bhimupi.org.in",
})

# Common Cyrillic / Greek homoglyphs mapped to ASCII equivalents
CONFUSABLE_MAP = str.maketrans({
    "\u0430": "a",  # Cyrillic a
    "\u0435": "e",  # Cyrillic e
    "\u043e": "o",  # Cyrillic o
    "\u0440": "p",  # Cyrillic r -> p
    "\u0441": "c",  # Cyrillic s -> c
    "\u0443": "y",  # Cyrillic u -> y
    "\u0445": "x",  # Cyrillic h -> x
    "\u0456": "i",  # Cyrillic i
    "\u0455": "s",  # Cyrillic s
    "\u0458": "j",  # Cyrillic j
    "\u03bf": "o",  # Greek omicron
    "\u03b1": "a",  # Greek alpha
    "\u03b5": "e",  # Greek epsilon
    "\u03c1": "p",  # Greek rho
    "\u0131": "i",  # Turkish dotless i
})

UPI_ID_RE = re.compile(r"\b([a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32})\b")
URL_EXTRACT_RE = re.compile(r"(?:https?|upi)://[^\s<>\"']+", re.IGNORECASE)
BARE_DOMAIN_RE = re.compile(r"\b([a-zA-Z0-9\u0080-\uffff-]{2,63}\.[a-zA-Z]{2,24})\b")
IPV4_RE = re.compile(r"^\d{1,3}(?:\.\d{1,3}){3}$")

COLLECT_TRAP_PATTERNS = (
    "enter pin to receive",
    "upi pin to receive",
    "pin to claim",
    "pin to get",
    "approve collect",
    "accept collect request",
    "scan to receive",
    "pay to verify",
    "receive money by entering pin",
    "pin adikkuka",
    "panam kittan pin",
    "പിൻ നൽകുക",
)

SUSPICIOUS_UPI_TOKENS = ("refund", "prize", "lottery", "kyc", "support", "helpline", "cashback", "reward", "gift")


class UpiLinkCheckResponse(BaseModel):
    input_type: Literal["upi_qr", "upi_id", "url", "text"]
    risk_level: Literal["low", "medium", "high", "critical"]
    risk_score: int = Field(..., ge=0, le=100)
    indicators: list[str] = Field(default_factory=list)
    reasons: list[str] = Field(default_factory=list)
    next_steps: list[str] = Field(default_factory=list)
    verified_channels: list[dict[str, str]] = Field(default_factory=list)
    disclaimer: str


def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def _registrable_host(host: str) -> str:
    h = host.strip().lower().rstrip(".")
    if h.startswith("www."):
        h = h[4:]
    return h


def _check_domain_lookalike(raw_host: str, indicators: list[str], reasons: list[str]) -> int:
    score = 0
    host = _registrable_host(raw_host)
    if not host:
        return 0

    if IPV4_RE.match(host):
        indicators.append("raw_ip_url")
        reasons.append("Uses a raw IP address instead of an official domain name.")
        score += 45

    if "xn--" in host:
        indicators.append("punycode_domain")
        reasons.append("Contains Punycode (xn--) internationalized domain encoding, often used in lookalike attacks.")
        score += 40

    has_non_ascii = any(ord(ch) > 127 for ch in host)
    normalized = unicodedata.normalize("NFKC", host).translate(CONFUSABLE_MAP)
    if has_non_ascii:
        indicators.append("homoglyph_characters")
        reasons.append("Domain contains non-ASCII / homoglyph characters that visually mimic Latin letters.")
        score += 45

    # Replace common digit substitutions (0->o, 1->i/l, 3->e, 5->s) for lookalike comparison
    leet_norm = normalized.translate(str.maketrans("0135", "oies"))

    if normalized in SHORTENER_DOMAINS:
        indicators.append("url_shortener")
        reasons.append(f"Uses a URL shortener ({normalized}) that hides the final destination.")
        score += 40

    tld = normalized.rsplit(".", 1)[-1] if "." in normalized else ""
    if tld in SUSPICIOUS_TLDS:
        indicators.append("suspicious_tld")
        reasons.append(f"Uses a high-risk top-level domain (.{tld}).")
        score += 25

    if has_non_ascii and normalized in VERIFIED_HOST_ALLOWLIST:
        indicators.append("lookalike_domain")
        reasons.append(f"Domain '{host}' uses homoglyph characters to impersonate '{normalized}'.")
        score += 45
    elif normalized not in VERIFIED_HOST_ALLOWLIST:
        for official in VERIFIED_HOST_ALLOWLIST:
            dist = min(_levenshtein(normalized, official), _levenshtein(leet_norm, official))
            # Check exact match after homoglyph/leet normalization or small edit distance
            if dist <= 2 or (official.split(".")[0] in normalized and not normalized.endswith(f".{official}")):
                indicators.append("lookalike_domain")
                reasons.append(f"Domain '{host}' closely resembles verified institution domain '{official}'.")
                score += 45
                break

    return score


def analyze_upi_or_link(raw_input: str) -> UpiLinkCheckResponse:
    """Perform strictly offline, deterministic URL/UPI/QR safety checks (zero SSRF)."""
    text = (raw_input or "").strip()
    if not text:
        return UpiLinkCheckResponse(
            input_type="text",
            risk_level="low",
            risk_score=0,
            indicators=["empty_input"],
            reasons=["No URL, UPI ID, or QR text was provided."],
            next_steps=["Paste a suspicious link, UPI ID (name@bank), or QR payload to inspect."],
            verified_channels=[],
            disclaimer="Deterministic heuristic check only — never a guarantee of safety.",
        )

    bounded = text[:MAX_INPUT_LENGTH]
    lower = bounded.lower()
    indicators: list[str] = []
    reasons: list[str] = []
    score = 0

    if len(text) > MAX_INPUT_LENGTH:
        indicators.append("truncated_oversized_input")
        reasons.append(f"Input exceeded {MAX_INPUT_LENGTH} characters and was truncated for safe inspection.")
        score += 10

    input_type: Literal["upi_qr", "upi_id", "url", "text"] = "text"

    # 1. Check UPI collect-vs-pay social engineering patterns
    for pat in COLLECT_TRAP_PATTERNS:
        if pat in lower:
            indicators.append("upi_collect_pin_trap")
            reasons.append("Claims you must enter your UPI PIN or approve a collect request to receive money.")
            score += 60
            break

    # 2. Parse explicit URLs / upi:// URIs
    urls = URL_EXTRACT_RE.findall(bounded)
    for raw_url in urls[:5]:
        if raw_url.lower().startswith("upi://"):
            input_type = "upi_qr"
            try:
                parsed_upi = urlparse(raw_url)
                qs = parse_qs(parsed_upi.query)
                pa = (qs.get("pa") or [""])[0].lower()
                if pa and any(tok in pa for tok in SUSPICIOUS_UPI_TOKENS):
                    indicators.append("suspicious_upi_handle")
                    reasons.append(f"UPI payee handle '{pa}' contains high-risk keywords (e.g. refund/prize/kyc).")
                    score += 45
                if "collect" in raw_url.lower():
                    indicators.append("upi_collect_uri")
                    reasons.append("UPI URI references a collect flow.")
                    score += 25
            except ValueError:
                indicators.append("malformed_upi_uri")
                reasons.append("Malformed upi:// QR payload.")
                score += 20
            continue

        input_type = "url"
        try:
            parsed = urlparse(raw_url)
        except ValueError:
            indicators.append("malformed_url")
            reasons.append("URL could not be parsed cleanly (malformed syntax).")
            score += 30
            continue

        if parsed.scheme.lower() == "http":
            indicators.append("insecure_http")
            reasons.append("Uses unencrypted http:// instead of https://.")
            score += 20

        if "@" in (parsed.netloc or ""):
            indicators.append("userinfo_authority_spoof")
            reasons.append("URL contains '@' in the authority section, which can disguise the real host.")
            score += 45

        host = parsed.hostname or ""
        if not host:
            indicators.append("malformed_url")
            reasons.append("URL is missing a valid hostname.")
            score += 30
        else:
            score += _check_domain_lookalike(host, indicators, reasons)
            if any(tok in raw_url.lower() for tok in ("kyc", "reward", "refund", "urgent", "verify", "lottery")):
                indicators.append("suspicious_url_lure")
                reasons.append("URL contains common financial-scam lure keywords (e.g. kyc, refund, reward, verify).")
                score += 20

    # 3. Bare domains if no explicit scheme URL was found
    if not urls:
        upi_matches = UPI_ID_RE.findall(bounded)
        if upi_matches:
            input_type = "upi_id"
            for handle in upi_matches[:3]:
                h_lower = handle.lower()
                if any(tok in h_lower for tok in SUSPICIOUS_UPI_TOKENS):
                    indicators.append("suspicious_upi_handle")
                    reasons.append(f"UPI ID '{h_lower}' uses impersonation/lure keywords.")
                    score += 35
        else:
            bare_domains = BARE_DOMAIN_RE.findall(bounded)
            if bare_domains:
                input_type = "url"
                for dom in bare_domains[:3]:
                    score += _check_domain_lookalike(dom, indicators, reasons)

    capped_score = min(100, score)
    if capped_score >= 70:
        risk_level: Literal["low", "medium", "high", "critical"] = "critical"
    elif capped_score >= 40:
        risk_level = "high"
    elif capped_score >= 20:
        risk_level = "medium"
    else:
        risk_level = "low"

    if not reasons:
        reasons.append("No deterministic red flags matched, but always verify the sender through an official app.")

    next_steps = [
        "Never enter your UPI PIN or OTP to receive money — PIN is only required when money leaves your account.",
        "Do not open shortened or lookalike links; type your bank's official address directly.",
    ]
    if risk_level in ("high", "critical"):
        next_steps.insert(0, "Stop immediately and do not pay or share credentials.")
        next_steps.append("If money was debited, call 1930 or report at cybercrime.gov.in within the first hour.")

    portal = VERIFIED_DIRECTORY[0]
    verified_channels = [
        {
            "institution": str(portal["institution"]),
            "toll_free_number": str(portal["toll_free_number"]),
            "website": str(portal["website"]),
        }
    ]

    return UpiLinkCheckResponse(
        input_type=input_type,
        risk_level=risk_level,
        risk_score=capped_score,
        indicators=list(dict.fromkeys(indicators)),
        reasons=reasons,
        next_steps=next_steps,
        verified_channels=verified_channels,
        disclaimer="Deterministic heuristic check only — never a guarantee of safety.",
    )
