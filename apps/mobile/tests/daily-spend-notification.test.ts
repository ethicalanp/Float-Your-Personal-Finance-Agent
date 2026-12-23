import {
  computeTodaySpendPaise,
  formatDailySpendMessage,
} from "../lib/daily-spend-notification";

describe("daily-spend-notification", () => {
  it("sums only today's debit transactions in paise", () => {
    const now = new Date("2026-12-23T18:30:00");
    const txs = [
      { amount: 450, direction: "debit", occurred_at: "2026-12-23T09:15:00" },
      { amount: 800.5, direction: "debit", occurred_at: "2026-12-23T14:00:00" },
      { amount: 5000, direction: "credit", occurred_at: "2026-12-23T10:00:00" },
      { amount: 999, direction: "debit", occurred_at: "2026-12-22T20:00:00" },
    ];
    expect(computeTodaySpendPaise(txs, now)).toBe(125050);
  });

  it("formats nightly spend notification copy deterministically", () => {
    expect(formatDailySpendMessage(125000)).toContain("You spent");
    expect(formatDailySpendMessage(125000)).toContain("today");
    expect(formatDailySpendMessage(0)).toContain("You spent ₹0 today");
  });
});
