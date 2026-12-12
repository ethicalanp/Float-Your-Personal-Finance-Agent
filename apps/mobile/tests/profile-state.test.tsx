import React from "react";
import { render, screen, waitFor } from "@testing-library/react-native";
import ProfileSettingsScreen from "@/app/profile";
import { getMobileApiClient } from "@/lib/api";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
}));

jest.mock("@/lib/api", () => ({
  getAccessToken: jest.fn(async () => "tok"),
  getApiBaseUrl: jest.fn(() => "http://10.0.2.2:8000"),
  getMobileApiClient: jest.fn(),
}));

jest.mock("@/modules/float-sms/src", () => ({
  isSmsTrackingSupported: () => false,
}));

jest.mock("@/context/AppContext", () => ({
  useApp: () => ({
    palette: {
      bg: "#0B1A20",
      card: "#11242B",
      cardLine: "#233A42",
      cardSoft: "#172A31",
      soft: "#172A31",
      ink: "#E8F2F0",
      mute: "#9FB3B0",
      cardMute: "#9FB3B0",
      accent: "#FF7E55",
      ok: "#10B981",
      bad: "#EF4444",
      ocean: "#38BDF8",
    },
    t: jest.requireActual("@/lib/i18n").getTranslation("en"),
    language: "en",
    setLanguage: jest.fn(),
    themeMode: "dark",
    setThemeMode: jest.fn(),
    hideAmounts: false,
    toggleHideAmounts: jest.fn(),
    screenCaptureProtected: false,
    setScreenCaptureProtected: jest.fn(),
    hapticsEnabled: true,
    setHapticsEnabled: jest.fn(),
    logout: jest.fn(),
  }),
}));

describe("ProfileSettingsScreen skeleton -> content -> error states", () => {
  it("shows error state with Retry when profile and billing requests fail instead of blank cards", async () => {
    (getMobileApiClient as jest.Mock).mockReturnValue({
      auth: {
        getSessions: jest.fn().mockRejectedValue(new Error("Network down")),
        getMethods: jest.fn().mockRejectedValue(new Error("Network down")),
        getProfile: jest.fn().mockRejectedValue(new Error("Network down")),
      },
      billing: {
        getEntitlements: jest.fn().mockRejectedValue(new Error("Network down")),
        getSubscription: jest.fn().mockRejectedValue(new Error("Network down")),
      },
    });

    await render(<ProfileSettingsScreen />);

    await waitFor(() => {
      expect(screen.queryByTestId("profile-skeleton")).toBeNull();
    });
    expect(screen.getByText(/Retry/i)).toBeTruthy();
  });

  it("renders entitlements card and hides skeleton once loaded", async () => {
    (getMobileApiClient as jest.Mock).mockReturnValue({
      auth: {
        getSessions: jest.fn().mockResolvedValue([]),
        getMethods: jest.fn().mockResolvedValue({ has_password: true, methods: ["email"] }),
        getProfile: jest.fn().mockResolvedValue({ ai_data_processing_consent: true }),
      },
      billing: {
        getEntitlements: jest.fn().mockResolvedValue({
          plan: "free",
          usage: { uploads_per_month: 1, chat_per_day: 2, goals: 0, recurring: 0 },
          limits: { uploads_per_month: 3, chat_per_day: 20, goals: 3, recurring: 10 },
        }),
        getSubscription: jest.fn().mockResolvedValue(null),
      },
    });

    await render(<ProfileSettingsScreen />);

    await waitFor(() => {
      expect(screen.getByTestId("entitlements-card")).toBeTruthy();
    });
    expect(screen.queryByTestId("profile-skeleton")).toBeNull();
  });
});
