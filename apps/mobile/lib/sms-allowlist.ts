/**
 * Bundled default allowlist of Indian bank, card, UPI, and wallet DLT sender headers.
 * Marked UNVERIFIED until checked against real bank headers on-device.
 * Server config (GET /api/v1/plan/sms/config) and user-added local headers extend this list.
 */
export const DEFAULT_BANK_SENDER_ALLOWLIST: readonly string[] = [
  // Major public & private banks (UNVERIFIED until checked against real headers)
  "HDFCBK",
  "HDFCCC",
  "SBIINB",
  "SBIPSG",
  "SBIUPI",
  "SBICRD",
  "SBIATM",
  "ICICIB",
  "AXISBK",
  "KOTAKB",
  "KOTAK",
  "FEDBNK",
  "SIBSMS",
  "INDUSB",
  "YESBNK",
  "IDFCFB",
  "PNBSMS",
  "BOIIND",
  "CANBNK",
  "UNIONB",
  "IABORB",
  "BOBSMS",
  "BOBTXN",
  "IDBIBK",
  "RBLBNK",
  "SCBANK",
  "CITIBK",
  "HSBCIN",
  "DBSSMS",
  "AUBANK",
  "BANDHN",
  "CSBBNK",
  "KGBANK",
  "KLGBNK",
  "ESAFBN",
  "UCOBNK",
  "CENTBK",
  "IOBCHN",
  "MAHABK",
  "PSBBNK",
  "JKBANK",
  "TMBANK",
  "CUBANK",
  "DCBBNK",
  "EQUITB",
  "UJJIVN",
  "KARB",
  "KBLBNK",
  "AMEXIN",
  // UPI & wallets (UNVERIFIED until checked against real headers)
  "GPAY",
  "PHONEPE",
  "PAYTM",
  "PAYTMB",
  "BHIMUPI",
  "AMZPAY",
  "AIRTEL",
  "JIOPAY",
  "CRED",
  "SLICE",
  "ONECARD",
  "LAZYPAY",
  "SIMPL",
  "MOBIKW",
  "FREECH",
  "BHARATPE",
  "RAZORP",
];

const DLT_PREFIX_RE = /^[A-Z]{2}[-:\s]/;
const DLT_SUFFIX_RE = /[-:\s][STPG]$/;
const NON_ALNUM_RE = /[^A-Z0-9]/g;
const SECRET_OTP_RE = /\b(otp|one[- ]time password|cvv|pin)\b|do not share|don't share|never share/i;

/**
 * Normalise an Indian TRAI DLT SMS sender header:
 * - Case-insensitive (uppercased)
 * - Strips 2-letter operator/circle prefix (e.g. VM-, AX-, JD-, AD-)
 * - Strips optional trailing DLT category suffix (-S, -T, -P, -G)
 * - Strips remaining non-alphanumeric characters
 *
 * Examples:
 *   "VM-HDFCBK-S" -> "HDFCBK"
 *   "AX-SBIINB"   -> "SBIINB"
 *   "JD-ICICIB-T" -> "ICICIB"
 */
export function normalizeSenderHeader(rawSender: string): string {
  if (!rawSender) return "";
  let s = rawSender.trim().toUpperCase();
  if (DLT_PREFIX_RE.test(s)) {
    s = s.slice(3);
  }
  if (DLT_SUFFIX_RE.test(s)) {
    s = s.slice(0, -2);
  }
  return s.replace(NON_ALNUM_RE, "");
}

/**
 * Privacy-safe display label for ignored senders in Diagnostics:
 * - Phone-number senders (7+ digits, optional leading +): masks last 4 digits (e.g. +9198765****)
 * - Alphanumeric DLT headers: returned trimmed as-is (max 24 chars), never message bodies.
 */
export function maskIgnoredSender(rawSender: string): string {
  const trimmed = (rawSender || "").trim();
  if (!trimmed) return "UNKNOWN";
  const digitsOnly = trimmed.replace(/[^\d]/g, "");
  const isPhoneLike = digitsOnly.length >= 7 && /^[\d+\-\s()]+$/.test(trimmed);
  if (isPhoneLike) {
    const prefix = trimmed.startsWith("+") ? "+" : "";
    const keepCount = Math.max(0, digitsOnly.length - 4);
    const visible = digitsOnly.slice(0, keepCount);
    return `${prefix}${visible}****`;
  }
  return trimmed.slice(0, 24);
}

/**
 * Merge bundled default allowlist + optional server extension + user-added local bank headers.
 */
export function mergeAllowlists(
  serverAllowlist?: readonly string[] | null,
  customBankSenders?: readonly string[] | null,
): string[] {
  const set = new Set<string>();
  for (const h of DEFAULT_BANK_SENDER_ALLOWLIST) {
    const norm = normalizeSenderHeader(h);
    if (norm) set.add(norm);
  }
  if (serverAllowlist) {
    for (const h of serverAllowlist) {
      const norm = normalizeSenderHeader(h);
      if (norm) set.add(norm);
    }
  }
  if (customBankSenders) {
    for (const h of customBankSenders) {
      const norm = normalizeSenderHeader(h);
      if (norm) set.add(norm);
    }
  }
  return Array.from(set);
}

/**
 * Transaction ingestion pipeline filter: matches normalised header against allowlist.
 */
export function isTransactionSenderAllowlisted(
  rawSender: string,
  allowlist: readonly string[],
): boolean {
  if (!rawSender || !rawSender.trim() || allowlist.length === 0) return false;
  const normalized = normalizeSenderHeader(rawSender);
  if (!normalized) return false;
  for (const entry of allowlist) {
    const clean = normalizeSenderHeader(entry);
    if (!clean) continue;
    if (normalized === clean || (clean.length >= 5 && normalized.includes(clean))) {
      return true;
    }
  }
  return false;
}

/**
 * Separate pipeline for Scam Detection (Protect):
 * Evaluates messages from BOTH allowlisted and non-allowlisted senders.
 * Never evaluates OTP / PIN / CVV messages.
 */
export function shouldEvaluateForScam(rawSender: string, body: string): boolean {
  if (!body || !body.trim()) return false;
  if (SECRET_OTP_RE.test(body)) return false;
  return Boolean(rawSender || body.trim());
}
