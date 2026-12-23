import {
  DEFAULT_BANK_SENDER_ALLOWLIST,
  isTransactionSenderAllowlisted,
  maskIgnoredSender,
  mergeAllowlists,
  normalizeSenderHeader,
  shouldEvaluateForScam,
} from "../lib/sms-allowlist";
import { parseFilteredSmsBatch, parseSingleFinancialSms } from "../lib/sms-parser";

describe("SMS Phase 1 Pipeline (Synthetic Fixtures Only)", () => {
  describe("Stage 1: Sender header normalisation", () => {
    it("strips 2-letter TRAI DLT prefix and optional -S/-T/-P/-G suffix case-insensitively", () => {
      expect(normalizeSenderHeader("VM-HDFCBK-S")).toBe("HDFCBK");
      expect(normalizeSenderHeader("AX-SBIINB")).toBe("SBIINB");
      expect(normalizeSenderHeader("JD-ICICIB-T")).toBe("ICICIB");
      expect(normalizeSenderHeader("ad-fedbnk-g")).toBe("FEDBNK");
      expect(normalizeSenderHeader("VK-AXISBK-P")).toBe("AXISBK");
      expect(normalizeSenderHeader("  sibsms  ")).toBe("SIBSMS");
    });

    it("masks phone-number senders while keeping alphanumeric DLT headers", () => {
      expect(maskIgnoredSender("+919000012345")).toBe("+91900001****");
      expect(maskIgnoredSender("9000012345")).toBe("900001****");
      expect(maskIgnoredSender("VM-XYZBNK-S")).toBe("VM-XYZBNK-S");
      expect(maskIgnoredSender("")).toBe("UNKNOWN");
    });
  });

  describe("Stage 2: Bundled default + server + local custom allowlist", () => {
    it("works offline when server allowlist is empty or unavailable", () => {
      const merged = mergeAllowlists(null, null);
      expect(merged.length).toBeGreaterThanOrEqual(DEFAULT_BANK_SENDER_ALLOWLIST.length);
      expect(isTransactionSenderAllowlisted("VM-HDFCBK-S", merged)).toBe(true);
      expect(isTransactionSenderAllowlisted("AX-SBIINB", merged)).toBe(true);
      expect(isTransactionSenderAllowlisted("JD-ICICIB-T", merged)).toBe(true);
      expect(isTransactionSenderAllowlisted("VM-UNKNOWNX-S", merged)).toBe(false);
    });

    it("extends allowlist with server headers and local 'Treat as bank' headers", () => {
      const merged = mergeAllowlists(["NEWBNK"], ["VM-COOPBK-S"]);
      expect(isTransactionSenderAllowlisted("AD-NEWBNK-T", merged)).toBe(true);
      expect(isTransactionSenderAllowlisted("JD-COOPBK-S", merged)).toBe(true);
    });
  });

  describe("Stage 3: Pipeline separation (transaction allowlist vs scam detection)", () => {
    it("evaluates non-allowlisted senders for scam detection while skipping OTPs", () => {
      expect(
        shouldEvaluateForScam("+919000012345", "Urgent: Your KYC expired, click https://example.invalid/kyc"),
      ).toBe(true);
      expect(
        shouldEvaluateForScam("VM-UNKNOWN-S", "Collect request of Rs.5000 pending"),
      ).toBe(true);
      expect(
        shouldEvaluateForScam("VM-HDFCBK-S", "123456 is your OTP for login. Do not share with anyone."),
      ).toBe(false);
    });
  });

  describe("Stage 4: Parser coverage (en / ml / manglish synthetic templates)", () => {
    const now = Date.parse("2026-12-23T08:00:00Z");

    it("parses English bank debit and credit templates and drops OTPs", () => {
      const res = parseFilteredSmsBatch([
        {
          sender: "VM-HDFCBK-S",
          body: "Rs.450.00 debited from HDFC Bank A/c XX1234 on 23-12-26 to ZOMATO via UPI Ref 123456789012. Avl Bal Rs.12,340.50",
          timestampMs: now,
        },
        {
          sender: "AX-SBIINB",
          body: "INR 2500.00 credited to your SBI A/c XX5678 via UPI from REFUND-MERCHANT Ref 987654321098.",
          timestampMs: now,
        },
        {
          sender: "VM-HDFCBK-S",
          body: "Your OTP is 000000 for Rs.500 txn. Do not share.",
          timestampMs: now,
        },
      ]);

      expect(res.parsed).toHaveLength(2);
      expect(res.parsed[0].direction).toBe("debit");
      expect(res.parsed[0].amount_paise).toBe(45000);
      expect(res.parsed[1].direction).toBe("credit");
      expect(res.parsed[1].amount_paise).toBe(250000);
      expect(res.unparsedCount).toBe(0);
    });

    it("parses Malayalam and Manglish synthetic transaction templates", () => {
      const mlDebit = parseSingleFinancialSms({
        sender: "AD-FEDBNK-S",
        body: "നിങ്ങളുടെ A/c 1234-ൽ നിന്ന് 350 രൂപ ഡെബിറ്റ് ചെയ്തു UPI Ref 111222333444",
        timestampMs: now,
      });
      expect(mlDebit).not.toBeNull();
      expect(mlDebit?.amount_paise).toBe(35000);
      expect(mlDebit?.direction).toBe("debit");

      const manglishCredit = parseSingleFinancialSms({
        sender: "VK-SIBSMS-T",
        body: "Ningalude A/c 4321 il 1200 roopa credit aayi via UPI Ref 555666777888",
        timestampMs: now,
      });
      expect(manglishCredit).not.toBeNull();
      expect(manglishCredit?.amount_paise).toBe(120000);
      expect(manglishCredit?.direction).toBe("credit");
    });
  });
});
