import { parseFilteredSmsBatch, parseSingleFinancialSms, sanitizeCounterpartyText } from "../lib/sms-parser";

describe("On-device SMS Parser & Filter Contract", () => {
  it("never parses or counts OTP, PIN, CVV, or do-not-share messages", () => {
    const traps = [
      "Your OTP is 482910 for Rs 5,000 txn at Amazon. Do not share.",
      "One-Time Password 991203 for a/c XX4321",
      "CVV 123 or PIN 4567 should never be shared for Rs 1000",
      "Hi how are you doing today?",
    ];
    const res = parseFilteredSmsBatch(
      traps.map((body, i) => ({ sender: "AX-HDFCBK-S", body, timestampMs: 1731660000000 + i * 1000 })),
    );
    expect(res.parsed).toHaveLength(0);
    expect(res.unparsedCount).toBe(0);
  });

  it("parses Indian banks including Kerala banks, lakh commas, cards, UPI, ATM, EMI, failed/refund", () => {
    const samples = [
      {
        sender: "JD-FEDBNK-S",
        body: "Rs.1,25,000.50 debited from A/c XX4321 to UPI/swiggy@okicici Ref 991122 Avl Bal Rs.2,50,000.00",
        expectBank: "Federal Bank",
        expectDir: "debit",
        expectPaise: 12500050,
        expectChannel: "UPI",
      },
      {
        sender: "VM-SIBSMS",
        body: "INR 15,000.00 credited to A/c XX8812 Salary NEFT Ref SIB123456",
        expectBank: "South Indian Bank",
        expectDir: "credit",
        expectPaise: 1500000,
        expectChannel: "NEFT",
      },
      {
        sender: "AX-HDFCBK-S",
        body: "Rs 3,499.00 spent on HDFC Credit Card XX9012 at Amazon Pay Ref TXN778899",
        expectBank: "HDFC Bank",
        expectDir: "debit",
        expectPaise: 349900,
        expectChannel: "card",
      },
      {
        sender: "VM-SBIINB",
        body: "Rs 2,000.00 withdrawn at ATM from A/c XX1122 Ref ATM998877",
        expectBank: "SBI",
        expectDir: "debit",
        expectPaise: 200000,
        expectChannel: "ATM",
      },
      {
        sender: "AX-AXISBK-S",
        body: "EMI ECS debit of Rs 12,500.00 failed for A/c XX3344 Ref ECS554433",
        expectBank: "Axis Bank",
        expectDir: "debit",
        expectPaise: 1250000,
        expectChannel: "EMI-ECS",
      },
      {
        sender: "ICICIB",
        body: "Rs 499.00 refund credited to A/c XX5566 from Zomato Ref REF112233",
        expectBank: "ICICI Bank",
        expectDir: "credit",
        expectPaise: 49900,
        expectChannel: "other",
      },
    ];

    for (const s of samples) {
      const parsed = parseSingleFinancialSms({ sender: s.sender, body: s.body, timestampMs: 1731660000000 });
      expect(parsed).not.toBeNull();
      expect(parsed?.bank_name).toBe(s.expectBank);
      expect(parsed?.direction).toBe(s.expectDir);
      expect(parsed?.amount_paise).toBe(s.expectPaise);
      expect(parsed?.channel).toBe(s.expectChannel);
    }
  });

  it("sanitizes untrusted counterparty strings (HTML tags, control chars, length cap)", () => {
    const clean = sanitizeCounterpartyText("<script>alert(1)</script>Swiggy\x00\x07 Orders " + "x".repeat(120));
    expect(clean.length).toBeLessThanOrEqual(80);
    expect(clean).not.toContain("<script>");
    expect(clean).not.toContain("\x00");
  });
});
