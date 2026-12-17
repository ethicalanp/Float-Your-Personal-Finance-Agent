export interface OfflineUpiCheckResult {
  riskTier: "low" | "medium" | "high";
  score: number;
  reasons: string[];
  guidance: string;
}

const SHORTENER_RE = /\b(bit\.ly|tinyurl\.com|t\.co|cutt\.ly|rb\.gy)\b/i;
const SUSPICIOUS_TLD_RE = /\.(xyz|top|tk|ml|ga|cf|gq|click|buzz)(\/|$|\?)/i;
const UPI_COLLECT_RE = /\b(collect|pin|otp|approve|refund|cashback|kyc|block|suspend|anydesk|teamviewer)\b/i;

/**
 * Deterministic offline UPI ID / link safety check. Never requires network.
 */
export function analyzeUpiOrLinkOffline(input: string): OfflineUpiCheckResult {
  const text = (input || "").trim();
  if (!text) {
    return {
      riskTier: "low",
      score: 0,
      reasons: [],
      guidance: "Paste a UPI ID (e.g. name@bank) or URL to inspect offline.",
    };
  }

  let score = 0;
  const reasons: string[] = [];

  if (SHORTENER_RE.test(text)) {
    score += 45;
    reasons.push("Uses a shortened URL that hides the final destination.");
  }
  if (SUSPICIOUS_TLD_RE.test(text)) {
    score += 40;
    reasons.push("Uses a high-risk domain extension.");
  }
  if (/^http:\/\//i.test(text)) {
    score += 20;
    reasons.push("Uses unencrypted http:// instead of https://.");
  }
  if (UPI_COLLECT_RE.test(text)) {
    score += 35;
    reasons.push("Mentions collect/OTP/KYC/remote-access terms often used in UPI scams.");
  }
  const atIdx = text.indexOf("@");
  if (atIdx > 0 && /\b(rbi|sbi|hdfc|icici|paytm|support|help|refund)\b/i.test(text.slice(0, atIdx))) {
    score += 25;
    reasons.push("UPI handle contains bank/support keywords — verify against official bank app.");
  }

  const clamped = Math.min(100, score);
  const riskTier: "low" | "medium" | "high" = clamped >= 60 ? "high" : clamped >= 25 ? "medium" : "low";
  const guidance =
    riskTier === "high"
      ? "Do NOT click, pay, or share OTP/PIN. Call 1930 or your bank's official helpline immediately."
      : riskTier === "medium"
        ? "Verify independently via your bank's official app before approving any UPI request."
        : "No obvious offline red flags found, but never enter your UPI PIN to receive money.";

  return { riskTier, score: clamped, reasons, guidance };
}
