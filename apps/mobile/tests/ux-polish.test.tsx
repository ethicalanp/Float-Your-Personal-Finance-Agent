import React from "react";
import { AccessibilityInfo } from "react-native";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { AppProvider } from "@/context/AppContext";
import { CashFlowBarsChart } from "@/components/CompactCharts";
import { hapticError, hapticSelect, hapticSuccess, hapticTick, setHapticsEnabled } from "@/lib/haptics";
import * as SecureStore from "expo-secure-store";
import { clearLastGoodCache, clearMemoryCache, readLastGood, runOptimistic, writeLastGood } from "@/lib/cache";
import { AnimatedNumber } from "@/lib/motion";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));

describe("M-C UX polish: haptics, reduce-motion & chart scrub", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setHapticsEnabled(true);
  });

  it("centralized haptics helper respects Settings toggle", () => {
    hapticSelect();
    hapticTick();
    hapticSuccess();
    hapticError();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(2);

    jest.clearAllMocks();
    setHapticsEnabled(false);
    hapticSelect();
    hapticTick();
    hapticSuccess();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it("AnimatedNumber falls back to static final value when reduceMotion is enabled", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const { findByTestId } = await render(
      <AnimatedNumber value={82} formatter={(n) => `${Math.round(n)} / 100`} testID="anim-score" />
    );
    const node = await findByTestId("anim-score");
    await waitFor(() => expect(node.props.children).toBe("82 / 100"));
  });

  it("CashFlowBarsChart supports tap/scrub exploration with haptic tick", async () => {
    const { findByText, findByTestId } = await render(
      <AppProvider>
        <CashFlowBarsChart
          hideAmounts={false}
          series={[
            { month: "2026-10", inflow: 80000, outflow: 45000, net_savings: 35000 },
            { month: "2026-11", inflow: 90000, outflow: 50000, net_savings: 40000 },
          ]}
        />
      </AppProvider>
    );

    const barLabel = await findByText("11");
    await fireEvent.press(barLabel);
    await findByTestId("cashflow-scrub-pill");
    expect(Haptics.impactAsync).toHaveBeenCalled();
  });

  it("runOptimistic applies immediately and rolls back with hapticError on failure", async () => {
    let state = ["A", "B"];
    await expect(
      runOptimistic({
        snapshot: state,
        apply: () => {
          state = ["A"];
        },
        rollback: (prev) => {
          state = prev;
        },
        commit: async () => {
          throw new Error("network");
        },
      }),
    ).rejects.toThrow("network");
    expect(state).toEqual(["A", "B"]);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith("error");
  });

  it("writeLastGood and readLastGood persist and return cached summary, and clearLastGoodCache wipes SecureStore on logout/switch", async () => {
    clearMemoryCache();
    await writeLastGood("home_summary", { score: 84 });
    clearMemoryCache();
    const cached = await readLastGood<{ score: number }>("home_summary");
    expect(cached).toEqual({ score: 84 });

    await clearLastGoodCache();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("float_cache_home_summary");
    expect(await readLastGood<{ score: number }>("home_summary")).toBeNull();
  });
});
