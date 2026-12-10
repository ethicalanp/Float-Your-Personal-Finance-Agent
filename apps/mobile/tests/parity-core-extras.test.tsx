import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { ApiError } from "@float/api-client";

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn() };
const mockAuthState = {
  capabilities: { email: true, google: true, phone: true },
  markAuthenticated: jest.fn(),
  updateRequired: null as { updateUrl: string; minSupportedVersion?: string } | null,
};

jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/context/AppContext", () => ({
  useApp: () => ({
    palette: {
      bg: "#fff",
      ink: "#0F172A",
      mute: "#475569",
      faint: "#94A3B8",
      card: "#fff",
      cardLine: "#E2E8F0",
      cardSoft: "#F8FAFC",
      cardMute: "#64748B",
      line: "#CBD5E1",
      soft: "#F1F5F9",
      ocean: "#0284C7",
      accent: "#0D9488",
      ok: "#16A34A",
      warn: "#D97706",
      bad: "#DC2626",
    },
    t: require("@/lib/i18n").getTranslation("en"),
    language: "en",
    themeMode: "light",
    hideAmounts: false,
    screenCaptureProtected: false,
    hapticsEnabled: true,
    capabilities: mockAuthState.capabilities,
    updateRequired: mockAuthState.updateRequired,
    markAuthenticated: mockAuthState.markAuthenticated,
    isAuthenticated: true,
    isOffline: false,
    setLanguage: jest.fn(),
    setThemeMode: jest.fn(),
    toggleHideAmounts: jest.fn(),
    setScreenCaptureProtected: jest.fn(),
    setHapticsEnabled: jest.fn(),
    logout: jest.fn(),
  }),
}));

jest.mock("@/lib/api", () => ({
  getMobileApiClient: jest.fn(),
  saveTokens: jest.fn(async () => {}),
  getApiBaseUrl: () => "http://127.0.0.1:8000",
  getAccessToken: jest.fn(async () => "tok"),
}));

import { getMobileApiClient } from "@/lib/api";
import VerifyEmailScreen from "@/app/verify-email";
import LoginScreen from "@/app/login";
import ProfileSettingsScreen from "@/app/profile";
import HomeScreen from "@/app/(tabs)/home";
import { UpdateRequiredScreen } from "@/components/UpdateRequiredScreen";

describe("Mobile parity core extras", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.capabilities = { email: true, google: true, phone: true };
    mockAuthState.updateRequired = { updateUrl: "https://float.money/download", minSupportedVersion: "2.0.0" };
  });

  it("VerifyEmailScreen handles resend and confirm token states", async () => {
    const requestEmailVerification = jest.fn().mockResolvedValue({ message: "sent" });
    const confirmEmailVerification = jest.fn().mockResolvedValue({ message: "ok" });
    (getMobileApiClient as jest.Mock).mockReturnValue({
      auth: { requestEmailVerification, confirmEmailVerification },
    });

    const { getByTestId, findByTestId } = await render(<VerifyEmailScreen />);
    await fireEvent.press(getByTestId("verify-email-resend"));
    await waitFor(() => expect(requestEmailVerification).toHaveBeenCalled());

    await fireEvent.changeText(getByTestId("verify-email-token"), "tok-123");
    await fireEvent.press(getByTestId("verify-email-confirm"));
    await waitFor(() => expect(confirmEmailVerification).toHaveBeenCalledWith({ token: "tok-123" }));
    expect(await findByTestId("verify-email-success")).toBeTruthy();
  });

  it("LoginScreen shows phone OTP only when capability is true and verifies OTP", async () => {
    const requestPhoneOtp = jest.fn().mockResolvedValue({ message: "sent" });
    const verifyPhoneOtp = jest.fn().mockResolvedValue({ access_token: "a", refresh_token: "r" });
    (getMobileApiClient as jest.Mock).mockReturnValue({
      auth: { requestPhoneOtp, verifyPhoneOtp },
    });

    const { getByTestId } = await render(<LoginScreen />);
    await fireEvent.press(getByTestId("login-phone"));
    await fireEvent.changeText(getByTestId("phone-number-input"), "+919876543210");
    await fireEvent.press(getByTestId("phone-send-otp"));
    await waitFor(() => expect(requestPhoneOtp).toHaveBeenCalledWith({ phone_number: "+919876543210" }));

    await fireEvent.changeText(getByTestId("phone-otp-input"), "123456");
    await fireEvent.press(getByTestId("phone-verify-otp"));
    await waitFor(() =>
      expect(verifyPhoneOtp).toHaveBeenCalledWith({ phone_number: "+919876543210", otp: "123456" }),
    );
  });

  it("HomeScreen toggles essential health insurance flag via PATCH endpoint", async () => {
    const updateHealthInsuranceFlag = jest.fn().mockResolvedValue({
      formula_version: "1.0",
      month: "2026-12",
      overall_score: 82,
      band: "strong",
      confidence: "high",
      available_components: 4,
      total_components: 5,
      has_essential_insurance: true,
      components: [],
      float_path: [],
      history: [],
      version_changed: false,
      disclaimer: "Educational",
    });
    (getMobileApiClient as jest.Mock).mockReturnValue({
      plan: {
        getHealthScore: jest.fn().mockResolvedValue({
          formula_version: "1.0",
          month: "2026-12",
          overall_score: 72,
          band: "steady",
          confidence: "high",
          available_components: 3,
          total_components: 5,
          has_essential_insurance: false,
          components: [],
          float_path: [],
          history: [],
          version_changed: false,
          disclaimer: "Educational",
        }),
        getNetWorthOverview: jest.fn().mockResolvedValue(null),
        getCashFlow: jest.fn().mockResolvedValue({ monthly_breakdown: [], top_categories: [] }),
        listTransactions: jest.fn().mockResolvedValue([]),
        listAccounts: jest.fn().mockResolvedValue([]),
        listCategories: jest.fn().mockResolvedValue([]),
        getBudget: jest.fn().mockResolvedValue(null),
        updateHealthInsuranceFlag,
      },
      recurring: { getReminders: jest.fn().mockResolvedValue({ due_soon: [], overdue: [] }) },
    });

    const { findByTestId } = await render(<HomeScreen />);
    const toggle = await findByTestId("health-insurance-toggle");
    await fireEvent(toggle, "valueChange", true);
    await waitFor(() => expect(updateHealthInsuranceFlag).toHaveBeenCalledWith({ has_essential_insurance: true }));
  });

  it("ProfileSettingsScreen handles 403 reauth_required on assistant purge and retries after reauth", async () => {
    const purgeConversations = jest
      .fn()
      .mockRejectedValueOnce(new ApiError(403, { error: { code: "reauth_required", message: "reauth_required" } }))
      .mockResolvedValueOnce({ deleted_conversations: 2 });
    const reauth = jest.fn().mockResolvedValue({ access_token: "new" });
    (getMobileApiClient as jest.Mock).mockReturnValue({
      auth: {
        getSessions: jest.fn().mockResolvedValue([]),
        getMethods: jest.fn().mockResolvedValue({ has_password: true, methods: ["password"] }),
        getProfile: jest.fn().mockResolvedValue({ ai_data_processing_consent: true }),
        reauth,
      },
      billing: {
        getEntitlements: jest.fn().mockResolvedValue({
          plan: "free",
          usage: { uploads_per_month: 0, chat_per_day: 0, goals: 0, recurring: 0 },
          limits: { uploads_per_month: 2, chat_per_day: 10, goals: 3, recurring: 5 },
        }),
        getSubscription: jest.fn().mockResolvedValue(null),
      },
      assistant: { purgeConversations },
    });

    const { findByTestId, getByTestId } = await render(<ProfileSettingsScreen />);
    const purgeBtn = await findByTestId("purge-assistant-btn");
    await fireEvent.press(purgeBtn);

    const pwInput = await findByTestId("reauth-password-input");
    await fireEvent.changeText(pwInput, "secret-123");
    await fireEvent.press(getByTestId("reauth-submit-btn"));

    await waitFor(() => expect(reauth).toHaveBeenCalledWith({ method: "password", password: "secret-123" }));
    await waitFor(() => expect(purgeConversations).toHaveBeenCalledTimes(2));
  });

  it("UpdateRequiredScreen renders blocking update CTA", async () => {
    const { getByTestId } = await render(<UpdateRequiredScreen />);
    expect(getByTestId("update-required-card")).toBeTruthy();
    expect(getByTestId("update-required-cta")).toBeTruthy();
  });
});
