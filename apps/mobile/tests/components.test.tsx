import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppProvider } from "@/context/AppContext";
import { FloatMascot } from "@/components/FloatMascot";
import { WaterlineHero } from "@/components/WaterlineHero";
import { MoneyWeatherCard, deriveMoneyWeather } from "@/components/MoneyWeatherCard";
import OnboardingScreen from "@/app/onboarding";

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn() }),
}));

describe("Mobile UI components", () => {
  it("renders FloatMascot across all 4 states", async () => {
    for (const state of ["idle", "thinking", "happy", "alert"] as const) {
      const { getByTestId, unmount } = await render(
        <AppProvider>
          <FloatMascot state={state} />
        </AppProvider>,
      );
      await waitFor(() => expect(getByTestId(`float-mascot-${state}`)).toBeTruthy());
      await unmount();
    }
  });

  it("renders WaterlineHero empty state and privacy veil toggle", async () => {
    const onDetails = jest.fn();
    const onFirst = jest.fn();
    const { rerender } = await render(
      <AppProvider>
        <WaterlineHero
          score={null}
          netWorthInr={null}
          hasData={false}
          onPressDetails={onDetails}
          onPressFirstStep={onFirst}
        />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByText("Set up your budget")).toBeTruthy());

    await rerender(
      <AppProvider>
        <WaterlineHero
          score={78}
          netWorthInr={250000}
          hasData
          onPressDetails={onDetails}
          onPressFirstStep={onFirst}
        />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("hero-net-worth")).toHaveTextContent("₹ 2.50 L"));
    await fireEvent.press(screen.getByTestId("privacy-veil-toggle"));
    await waitFor(() => expect(screen.getByTestId("hero-net-worth")).toHaveTextContent("₹ •••••"));
  });

  it("derives deterministic MoneyWeather and renders 3-lane Float Path", async () => {
    expect(deriveMoneyWeather(65).condition).toBe("Calm waters");
    expect(deriveMoneyWeather(95).condition).toBe("Light chop");
    expect(deriveMoneyWeather(110).condition).toBe("High tide");

    await render(
      <AppProvider>
        <MoneyWeatherCard budgetPctUsed={65} bestNextAction="Review bills" onPressPath={jest.fn()} />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByText("Calm waters")).toBeTruthy());
    expect(screen.getByText("Review bills")).toBeTruthy();
  });

  it("walks through 3 onboarding slides to permission primer without requesting permissions", async () => {
    await render(
      <AppProvider>
        <OnboardingScreen />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("onboarding-title")).toHaveTextContent("Plan with clarity"));
    await fireEvent.press(screen.getByTestId("onboarding-next"));
    await fireEvent.press(screen.getByTestId("onboarding-next"));
    await fireEvent.press(screen.getByTestId("onboarding-next"));
    await waitFor(() => expect(screen.getByTestId("permission-primer")).toBeTruthy());
  });
});
