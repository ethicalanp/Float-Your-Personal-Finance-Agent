import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AppProvider } from "@/context/AppContext";
import * as apiModule from "@/lib/api";
import ProtectTabScreen from "@/app/(tabs)/protect";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useSegments: () => ["(tabs)", "protect"],
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

const mockAuth = {
  getCapabilities: jest.fn().mockResolvedValue({ email: true, google: false, phone: false }),
};

describe("Slice 2 — Protect parity screen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("checks suspicious SMS/UPI/link and renders risk tier + reasons", async () => {
    const checkScam = jest.fn().mockResolvedValue({
      analysis: {
        is_scam: true,
        risk_tier: "CRITICAL",
        risk_score: 92,
        summary: "Urgent KYC suspension scam detected.",
        reasons: ["Asks for OTP/KYC click"],
        recommendations: ["Call 1930 immediately"],
      },
    });
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      protect: {
        getRecoveryCases: jest.fn().mockResolvedValue([]),
        listRecoveryReminders: jest.fn().mockResolvedValue([]),
        getVerifiedContacts: jest.fn().mockResolvedValue([]),
        checkScam,
      },
    } as never);

    const { findByTestId, findByText } = await render(
      <AppProvider>
        <ProtectTabScreen />
      </AppProvider>
    );

    const input = await findByTestId("scam-check-input");
    await fireEvent.changeText(input, "Your SBI KYC is blocked click http://bit.ly/fake");
    await fireEvent.press(await findByTestId("scam-check-btn"));
    await findByTestId("scam-check-result");
    await findByText("CRITICAL (92/100)");
    expect(checkScam).toHaveBeenCalled();
  });

  it("switches to Verified Contacts tab and searches official helplines", async () => {
    const searchVerifiedContacts = jest.fn().mockResolvedValue([
      {
        id: "c1",
        institution_name: "State Bank of India",
        category: "bank",
        official_phone: "1800111109",
        helpline_type: "Fraud Desk",
        verified_at: "2026-01-01T00:00:00Z",
      },
    ]);
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      protect: {
        getRecoveryCases: jest.fn().mockResolvedValue([]),
        listRecoveryReminders: jest.fn().mockResolvedValue([]),
        getVerifiedContacts: jest.fn().mockResolvedValue([]),
        searchVerifiedContacts,
      },
    } as never);

    const { findByText, findByTestId } = await render(
      <AppProvider>
        <ProtectTabScreen />
      </AppProvider>
    );

    await fireEvent.press(await findByText("Verified Contacts"));
    const searchInput = await findByTestId("contacts-search-input");
    await fireEvent.changeText(searchInput, "SBI");
    await waitFor(() => expect(searchVerifiedContacts).toHaveBeenCalledWith("SBI"));
    await findByText("State Bank of India");
  });
});
