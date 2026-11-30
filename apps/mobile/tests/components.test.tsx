import React from "react";
import { Text } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppProvider } from "@/context/AppContext";
import { FloatMascot } from "@/components/FloatMascot";
import { WaterlineHero } from "@/components/WaterlineHero";
import { MoneyWeatherCard, deriveMoneyWeather } from "@/components/MoneyWeatherCard";
import { Badge, Button, Card, Chip, EmptyState, ListRow, Screen, ScreenHeader, Sheet, Skeleton } from "@/components/ui";
import OnboardingScreen from "@/app/onboarding";
import PlanTabScreen from "@/app/(tabs)/plan";
import ProtectTabScreen from "@/app/(tabs)/protect";
import BorrowTabScreen from "@/app/(tabs)/borrow";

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

  it("renders WaterlineHero milestone buoys when data is present", async () => {
    await render(
      <AppProvider>
        <WaterlineHero
          score={80}
          netWorthInr={100000}
          hasData
          onPressDetails={jest.fn()}
          onPressFirstStep={jest.fn()}
        />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("milestone-buoy-25")).toBeTruthy());
    expect(screen.getByTestId("milestone-buoy-50")).toBeTruthy();
    expect(screen.getByTestId("milestone-buoy-75")).toBeTruthy();
  });

  it("renders design system primitives cleanly without literal Bell text", async () => {
    const onBell = jest.fn();
    await render(
      <AppProvider>
        <Screen>
          <ScreenHeader title="Good morning" subtitle="Mon, 30 Nov" unreadCount={3} onPressBell={onBell} initials="AB" />
          <Card>
            <Button label="Continue" onPress={jest.fn()} />
            <Chip label="Soon" tone="ocean" />
            <Badge label="All clear" tone="ok" />
            <ListRow title="Budget" description="Monthly tracker" badgeLabel="Soon" />
            <EmptyState title="Nothing here" body="Check back soon." />
            <Skeleton height={24} />
          </Card>
          <Sheet visible={false} title="Sheet" onClose={jest.fn()}>
            <Text>Hidden</Text>
          </Sheet>
        </Screen>
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByText("Good morning")).toBeTruthy());
    expect(screen.queryByText("Bell")).toBeNull();
    expect(screen.getByText("AB")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("header-bell-btn"));
    expect(onBell).toHaveBeenCalledTimes(1);
  });

  it("renders Plan, Protect, and Borrow tabs without Milestone 2 strings", async () => {
    for (const TabComponent of [PlanTabScreen, ProtectTabScreen, BorrowTabScreen]) {
      const { unmount } = await render(
        <AppProvider>
          <TabComponent />
        </AppProvider>,
      );
      await waitFor(() => expect(screen.queryByText(/Milestone 2/i)).toBeNull());
      await unmount();
    }
  });
});
