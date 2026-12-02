import React from "react";
import { Text } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppProvider } from "@/context/AppContext";
import { FloatMascot } from "@/components/FloatMascot";
import { WaterlineHero, deriveWaterlineLevel } from "@/components/WaterlineHero";
import { MoneyWeatherCard, deriveFloatPathNodes, deriveMoneyWeather } from "@/components/MoneyWeatherCard";
import { Badge, Button, Card, Chip, EmptyState, ListRow, Screen, ScreenHeader, Sheet, Skeleton } from "@/components/ui";
import OnboardingScreen from "@/app/onboarding";
import PlanTabScreen from "@/app/(tabs)/plan";
import ProtectTabScreen from "@/app/(tabs)/protect";
import BorrowTabScreen from "@/app/(tabs)/borrow";
import ChatTabScreen, { deriveSuggestedPrompts } from "@/app/(tabs)/chat";

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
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

  it("renders WaterlineHero empty, score, high, and privacy veil states", async () => {
    expect(deriveWaterlineLevel(null, null, false).levelPct).toBe(18);
    expect(deriveWaterlineLevel(null, 250000, true).milestoneLabel).toContain("5.00 L");
    expect(deriveWaterlineLevel(92, 500000, true).levelPct).toBe(88);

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
    await waitFor(() => expect(screen.getByText("Upload a statement to set your waterline")).toBeTruthy());

    await rerender(
      <AppProvider>
        <WaterlineHero
          score={45}
          netWorthInr={150000}
          hasData
          onPressDetails={onDetails}
          onPressFirstStep={onFirst}
        />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("hero-health-score")).toHaveTextContent("45 / 100"));

    await rerender(
      <AppProvider>
        <WaterlineHero
          score={85}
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

  it("derives deterministic MoneyWeather and FloatPath states", async () => {
    expect(deriveMoneyWeather(null).state).toBe("empty");
    expect(deriveMoneyWeather(65).state).toBe("calm");
    expect(deriveMoneyWeather(95).state).toBe("choppy");
    expect(deriveMoneyWeather(110).state).toBe("stormy");

    const lockedNodes = deriveFloatPathNodes({ hasBudget: false, hasScore: false, borrowReady: false });
    expect(lockedNodes.map((n) => n.status)).toEqual(["current", "locked", "locked"]);
    const activeNodes = deriveFloatPathNodes({ hasBudget: true, hasScore: true, borrowReady: false });
    expect(activeNodes.map((n) => n.status)).toEqual(["done", "done", "current"]);

    const { rerender } = await render(
      <AppProvider>
        <MoneyWeatherCard budgetPctUsed={null} bestNextAction="Set your budget" onPressPath={jest.fn()} />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("money-weather-empty")).toBeTruthy());
    expect(screen.getByTestId("float-path-protect-current")).toBeTruthy();
    expect(screen.getByTestId("float-path-plan-locked")).toBeTruthy();

    await rerender(
      <AppProvider>
        <MoneyWeatherCard budgetPctUsed={65} hasScore bestNextAction="Review bills" onPressPath={jest.fn()} />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("money-weather-calm")).toBeTruthy());
    expect(screen.getByTestId("float-path-protect-done")).toBeTruthy();
    expect(screen.getByText("Review bills")).toBeTruthy();

    await rerender(
      <AppProvider>
        <MoneyWeatherCard budgetPctUsed={95} bestNextAction="Trim wants" onPressPath={jest.fn()} />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("money-weather-choppy")).toBeTruthy());

    await rerender(
      <AppProvider>
        <MoneyWeatherCard budgetPctUsed={115} bestNextAction="Pause non-essentials" onPressPath={jest.fn()} />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("money-weather-stormy")).toBeTruthy());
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

  it("renders Float.ai chat empty state with capability chips and state-aware prompts", async () => {
    expect(deriveSuggestedPrompts({ hasConsent: false, isOffline: false })).toHaveLength(3);
    expect(deriveSuggestedPrompts({ hasConsent: true, isOffline: true })).toHaveLength(3);
    expect(deriveSuggestedPrompts({ hasConsent: true, isOffline: false })).toHaveLength(4);

    await render(
      <AppProvider>
        <ChatTabScreen />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("chat-empty-state")).toBeTruthy());
    expect(screen.getByText("Budget")).toBeTruthy();
    expect(screen.getByText("Scam check")).toBeTruthy();
    expect(screen.getByText("Loan readiness")).toBeTruthy();
    expect(screen.getByText("SIP")).toBeTruthy();
  });

  it("renders ProtectTabScreen with Call 1930, Report Incident, and official portal actions", async () => {
    await render(
      <AppProvider>
        <ProtectTabScreen />
      </AppProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("report-incident-btn")).toBeTruthy());
    expect(screen.getByText("Call 1930")).toBeTruthy();
    expect(screen.getByText("Open cybercrime.gov.in")).toBeTruthy();
  });
});
