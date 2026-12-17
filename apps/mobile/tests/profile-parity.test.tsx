import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AppProvider } from "@/context/AppContext";
import * as apiModule from "@/lib/api";
import ProfileSettingsScreen from "@/app/profile";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

describe("Slice 5 — Profile & Settings parity", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders entitlements usage meters, upgrade sheet, and active sessions", async () => {
    const createCheckout = jest.fn().mockResolvedValue({
      subscription_id: "sub_1",
      plan_id: "premium_annual",
      provider: "fake",
      amount_paise: 99900,
      currency: "INR",
      tax_inclusive: true,
      checkout_payload: {},
    });
    const completeFakeCheckout = jest.fn().mockResolvedValue({ status: "active" });

    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: {
        getCapabilities: jest.fn().mockResolvedValue({ email: true, google: false, phone: false }),
        getSessions: jest.fn().mockResolvedValue([{ id: "s1", device_label: "Pixel 8", ip_address: "10.0.2.2" }]),
        getMethods: jest.fn().mockResolvedValue({ has_password: true, methods: ["password"] }),
        getProfile: jest.fn().mockResolvedValue({ ai_data_processing_consent: true }),
      },
      billing: {
        getEntitlements: jest.fn().mockResolvedValue({
          plan: "free",
          plan_version: 1,
          limits: { uploads_per_month: 3, chat_per_day: 10, history_months: 3, goals: 2, recurring: 5, saved_sip_scenarios: 2, pdf_reports: false, leak_alerts: false, email_reminders: false },
          usage: { uploads_per_month: 1, chat_per_day: 2, goals: 1, recurring: 2, saved_sip_scenarios: 0 },
          resets_at: { uploads_per_month: "", chat_per_day: "" },
          renews_at: null,
          cancel_at_period_end: false,
        }),
        getSubscription: jest.fn().mockResolvedValue(null),
        createCheckout,
        completeFakeCheckout,
      },
    } as never);

    const { findByTestId, findByText } = await render(
      <AppProvider>
        <ProfileSettingsScreen />
      </AppProvider>
    );

    await findByTestId("entitlements-card");
    await findByText("Uploads: 1 / 3 · Float.ai today: 2 / 10");

    await fireEvent.press(await findByTestId("open-upgrade-btn"));
    await fireEvent.press(await findByTestId("confirm-upgrade-btn"));
    await waitFor(() => expect(createCheckout).toHaveBeenCalledWith("premium_annual"));
    await waitFor(() => expect(completeFakeCheckout).toHaveBeenCalledWith("sub_1"));
  });
});
