import type { SmsTransactionIn } from "@float/api-client";

export const SMS_PARSER_VERSION = "sms-parser-v1.0.0";

export interface RawFilteredSms {
  sender: string;
  body: string;
  timestampMs: number;
  simSlot?: number;
}

export interface ParsedSmsResult {
  parsed: SmsTransactionIn[];
  unparsedCount: number;
  unparsedBySender: Record<string, number>;
}

const SECRET_RE = /\b(otp|one[- ]time password|cvv|pin)\b|do not share|don't share|never share/i;
const FINANCIAL_RE = /\b(debited|credited|spent|upi|a\/c|acct|account|rs\.?|inr|txn|withdrawn|emi|ecs|paid|sent|received|neft|imps|atm|refund|reversed|roopa|ayachu|kitti|debit\s*aayi|credit\s*aayi)\b|₹|രൂപ|ഡെബിറ്റ്|ക്രെഡിറ്റ്|അയച്ചു|ലഭിച്ചു/i;
const AMOUNT_RE = /(?:rs\.?|inr|₹|roopa|രൂപ)\s*([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:rs\.?|inr|₹|roopa|രൂപ)/i;
const BAL_RE = /(?:avl\.?\s*bal|avail\.?\s*bal|bal(?:ance)?)\s*(?:is|:)?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i;
const LAST4_RE = /(?:a\/c|acct|account|card)\s*(?:no\.?|ending|xx+|\*+)?\s*(\d{4})\b/i;
const REF_RE = /(?:ref(?:\s*no)?|utr|rrn|txn\s*id)[:\s#-]*([A-Z0-9]{6,24})/i;
const VPA_RE = /([a-z0-9._-]+@[a-z0-9]+)/i;
const AT_TO_RE = /\b(?:at|to|towards|from)\s+([A-Za-z0-9 &._-]{2,40})/i;

const BANK_HEADERS: [RegExp, string][] = [
  [/HDFC/i, "HDFC Bank"],
  [/SBI|SBIPSG|SBIINB|SBIUPI|SBICRD/i, "SBI"],
  [/ICICI/i, "ICICI Bank"],
  [/AXIS/i, "Axis Bank"],
  [/KOTAK/i, "Kotak Bank"],
  [/FEDBNK|FEDERAL/i, "Federal Bank"],
  [/SIBSMS|SIBL|SOUTH\s*INDIAN/i, "South Indian Bank"],
  [/GPAY/i, "Google Pay"],
  [/PHONEPE/i, "PhonePe"],
  [/PAYTM/i, "Paytm"],
  [/AMZPAY|AMAZON/i, "Amazon Pay"],
];

export function sanitizeCounterpartyText(raw: string | null | undefined, maxLen = 80): string {
  if (!raw) return "Unknown";
  const cleaned = raw
    .replace(/[\x00-\x1f\x7f]/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || "Unknown").slice(0, maxLen);
}

function parseAmountToPaise(numStr: string | undefined): number | null {
  if (!numStr) return null;
  const normalized = numStr.replace(/,/g, "");
  const val = Number(normalized);
  if (!Number.isFinite(val) || val <= 0) return null;
  return Math.round(val * 100);
}

export function detectBank(sender: string, body: string = ""): string {
  for (const [re, label] of BANK_HEADERS) {
    if (re.test(sender)) return label;
  }
  for (const [re, label] of BANK_HEADERS) {
    if (re.test(body)) return label;
  }
  return "Bank";
}

function detectChannel(body: string): SmsTransactionIn["channel"] {
  const lower = body.toLowerCase();
  if (lower.includes("upi") || VPA_RE.test(body)) return "UPI";
  if (lower.includes("atm") || lower.includes("withdrawn")) return "ATM";
  if (lower.includes("emi") || lower.includes("ecs") || lower.includes("nach")) return "EMI-ECS";
  if (lower.includes("neft")) return "NEFT";
  if (lower.includes("imps")) return "IMPS";
  if (lower.includes("card")) return "card";
  return "other";
}

function detectStatus(body: string): SmsTransactionIn["status"] {
  const lower = body.toLowerCase();
  if (lower.includes("declined")) return "declined";
  if (lower.includes("failed")) return "failed";
  if (lower.includes("reversed") || lower.includes("reversal")) return "reversal";
  if (lower.includes("refund")) return "refund";
  return "posted";
}

function inferCategory(cp: string, channel: SmsTransactionIn["channel"], direction: "debit" | "credit"): string {
  if (direction === "credit") return "Income";
  const lower = cp.toLowerCase();
  if (lower.includes("swiggy") || lower.includes("zomato")) return "Dining";
  if (lower.includes("kseb") || lower.includes("airtel") || lower.includes("jio")) return "Utilities";
  if (channel === "EMI-ECS") return "EMI";
  return "Other";
}

export function parseSingleFinancialSms(msg: RawFilteredSms): SmsTransactionIn | null {
  const body = (msg.body || "").trim();
  if (!body || SECRET_RE.test(body) || !FINANCIAL_RE.test(body)) {
    return null;
  }

  const amtMatch = AMOUNT_RE.exec(body);
  const amountPaise = parseAmountToPaise(amtMatch?.[1] || amtMatch?.[2]);
  if (!amountPaise) return null;

  const lower = body.toLowerCase();
  const isCredit =
    (/(?:\b(credited|received|refund|reversed|salary|deposited|kitti|credit\s*aayi)\b|ക്രെഡിറ്റ്|ലഭിച്ചു)/i.test(lower)) &&
    !(/(?:\b(debited|spent|withdrawn|paid|ayachu|debit\s*aayi)\b|ഡെബിറ്റ്|അയച്ചു)/i.test(lower));
  const direction: "debit" | "credit" = isCredit ? "credit" : "debit";

  const last4Match = LAST4_RE.exec(body);
  const accountLast4 = last4Match?.[1] || "0000";

  const balMatch = BAL_RE.exec(body);
  const reportedBalancePaise = parseAmountToPaise(balMatch?.[1]);

  const refMatch = REF_RE.exec(body);
  const referenceId = refMatch?.[1] || null;

  const vpaMatch = VPA_RE.exec(body);
  const atToMatch = AT_TO_RE.exec(body);
  const rawCounterparty = vpaMatch?.[1] || atToMatch?.[1] || msg.sender;
  const counterparty = sanitizeCounterpartyText(rawCounterparty, 80);

  const bankName = detectBank(msg.sender, body);
  const channel = detectChannel(body);
  const status = detectStatus(body);

  let confidence = 0.7;
  if (last4Match) confidence += 0.1;
  if (refMatch) confidence += 0.1;
  if (bankName !== "Bank") confidence += 0.05;
  confidence = Math.min(0.99, Math.round(confidence * 100) / 100);

  const tsIso = new Date(msg.timestampMs || Date.now()).toISOString();
  const minuteBucket = tsIso.slice(0, 16);
  const dedupeKey = `${accountLast4}|${amountPaise}|${direction}|${minuteBucket}|${referenceId || counterparty}`;

  return {
    dedupe_key: dedupeKey,
    bank_name: bankName,
    account_last4: accountLast4,
    amount_paise: amountPaise,
    direction,
    transaction_at: tsIso,
    counterparty,
    channel,
    reference_id: referenceId,
    status,
    category: inferCategory(counterparty, channel, direction),
    reported_balance_paise: reportedBalancePaise,
    confidence_score: confidence,
    parser_version: SMS_PARSER_VERSION,
  };
}

export function parseFilteredSmsBatch(messages: RawFilteredSms[]): ParsedSmsResult {
  const parsed: SmsTransactionIn[] = [];
  let unparsedCount = 0;
  const unparsedBySender: Record<string, number> = {};

  for (const msg of messages) {
    if (SECRET_RE.test(msg.body || "")) {
      // Never count or propagate OTP/PIN/CVV messages
      continue;
    }
    const item = parseSingleFinancialSms(msg);
    if (item) {
      parsed.push(item);
    } else if (FINANCIAL_RE.test(msg.body || "")) {
      unparsedCount += 1;
      const key = detectBank(msg.sender, msg.body || "") || msg.sender.slice(0, 24) || "Unknown";
      unparsedBySender[key] = (unparsedBySender[key] || 0) + 1;
    }
  }

  return { parsed, unparsedCount, unparsedBySender };
}
