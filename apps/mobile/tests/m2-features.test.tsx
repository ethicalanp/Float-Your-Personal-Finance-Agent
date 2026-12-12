import React from "react";
import { render } from "@testing-library/react-native";
import { allocateBudgetPaiseClient } from "../lib/budget-math";
import { analyzeUpiOrLinkOffline } from "../lib/protect-offline";
import { filterKnownMobileActions, ChatActionsList } from "../components/ChatActions";
import { mapApiError } from "../lib/errors";
import { ApiError } from "@float/api-client";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock("../context/AppContext", () => ({
  useApp: () => ({
    palette: {
      ink: "#0f172a",
      mute: "#64748b",
      soft: "#f1f5f9",
      good: "#16a34a",
      bad: "#dc2626",
      warn: "#d97706",
      accent: "#0ea5e9",
      accentInk: "#ffffff",
      line: "#cbd5e1",
    },
    hideAmounts: false,
  }),
}));

describe("Stage 1 & 2 Mobile Logic and Components", () => {
  it("allocates paise with largest-remainder rounding summing strictly to total", () => {
    const alloc = allocateBudgetPaiseClient(10_003, 50, 30, 20);
    expect(alloc.needsPaise + alloc.wantsPaise + alloc.savingsPaise).toBe(10_003);
    expect(alloc.needsPaise).toBe(5001);
    expect(alloc.wantsPaise).toBe(3001);
    expect(alloc.savingsPaise).toBe(2001);
  });

  it("checks UPI handles and shortened/suspicious links offline", () => {
    const high = analyzeUpiOrLinkOffline("http://bit.ly/kyc-block-otp");
    expect(high.riskTier).toBe("high");
    expect(high.score).toBeGreaterThanOrEqual(60);

    const low = analyzeUpiOrLinkOffline("merchant@okicici");
    expect(low.riskTier).toBe("low");
  });

  it("filters unknown assistant action types and renders known open_screen and draft_card", async () => {
    const filtered = filterKnownMobileActions([
      { type: "unknown_future_type", foo: 1 },
      { type: "open_screen", route_key: "goals", label: "Open Goals" },
      {
        type: "draft_card",
        draft_kind: "goal",
        title: "Draft Savings Goal",
        summary: "Save ₹25,000",
        payload: { name: "Emergency", target_amount_paise: 2500000, priority: 1 },
      },
    ]);
    expect(filtered).toHaveLength(2);

    const screen = await render(<ChatActionsList actions={filtered} />);
    expect(screen.getByText("Open Goals")).toBeTruthy();
    expect(screen.getByText("Draft Savings Goal")).toBeTruthy();
    expect(screen.getByText("Confirm")).toBeTruthy();
    expect(screen.queryByText("unknown_future_type")).toBeNull();
  });

  it("maps HTTP 401/403/404/413/422/429/503 errors with requestId", () => {
    for (const status of [401, 403, 404, 413, 422, 429, 503, 500]) {
      const mapped = mapApiError(
        new ApiError(status, { error: { code: "ERR", message: "err", request_id: "req-123" } }),
      );
      expect(mapped.message).toContain("Ref: req-123");
    }
  });
});
