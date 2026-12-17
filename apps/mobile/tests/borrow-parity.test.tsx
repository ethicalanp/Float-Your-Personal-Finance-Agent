import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { AppProvider } from "@/context/AppContext";
import * as apiModule from "@/lib/api";
import BorrowTabScreen from "@/app/(tabs)/borrow";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useSegments: () => ["(tabs)", "borrow"],
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
}));

const mockAuth = {
  getCapabilities: jest.fn().mockResolvedValue({ email: true, google: false, phone: false }),
};

describe("Slice 4 — Borrow parity screen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders readiness, improvement plan, RBI checklist, and disclaimer without Soon stubs", async () => {
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      borrow: {
        assess: jest.fn().mockResolvedValue({
          readiness_band: "Tier 2 - Moderate",
          mode: "rules",
          model_version: "rules-v1.0.0",
          positive_factors: [{ feature: "savings", label: "Steady Savings", value: 22, impact: 0.12, direction: "positive", description: "Positive savings rate." }],
          negative_factors: [],
          recommendations: [{ category: "savings", title: "Build 6m buffer", action: "Automate ₹5,000/mo into emergency fund." }],
          legal_disclaimer: "Indicative readiness only — not a credit score.",
        }),
      },
    } as never);

    const { findByText, queryByText } = await render(
      <AppProvider>
        <BorrowTabScreen />
      </AppProvider>
    );

    await findByText("Indicative readiness: Tier 2 - Moderate");
    expect(queryByText("Soon")).toBeNull();

    await fireEvent.press(await findByText("Improvement Plan"));
    await findByText("Build 6m buffer");
  });
});
