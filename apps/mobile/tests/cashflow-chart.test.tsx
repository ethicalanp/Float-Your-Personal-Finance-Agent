import React from "react";
import { PixelRatio } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { CashFlowBarsChart } from "@/components/CompactCharts";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
}));

jest.mock("@/context/AppContext", () => ({
  useApp: () => ({
    palette: {
      ink: "#E8F2F0",
      cardMute: "#9FB3B0",
      cardSoft: "#172A31",
      cardLine: "#233A42",
      ok: "#10B981",
      bad: "#EF4444",
    },
    language: "en",
  }),
}));

describe("CashFlowBarsChart", () => {
  it("renders no inflow/outflow bars for all-zero months and shows ₹0 label", async () => {
    await render(
      <CashFlowBarsChart
        series={[
          { month: "2026-09", inflow: 0, outflow: 0, net_savings: 0, savings_rate_pct: 0 },
          { month: "2026-10", inflow: 0, outflow: 0, net_savings: 0, savings_rate_pct: 0 },
        ]}
        hideAmounts={false}
      />,
    );
    expect(screen.getAllByText(/₹\s*0/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId("cashflow-zero-2026-09")).toBeTruthy();
    expect(screen.queryByTestId("cashflow-inflow-2026-09")).toBeNull();
    expect(screen.queryByTestId("cashflow-outflow-2026-09")).toBeNull();
  });

  it("scales one-month data to max height and agrees with net_savings label", async () => {
    await render(
      <CashFlowBarsChart
        series={[{ month: "2026-11", inflow: 40000, outflow: 15000, net_savings: 25000, savings_rate_pct: 62.5 }]}
        hideAmounts={false}
      />,
    );
    expect(screen.getByText(/25,000/)).toBeTruthy();
    expect(screen.getByTestId("cashflow-inflow-2026-11").props.height).toBe(64);
    expect(screen.getByTestId("cashflow-outflow-2026-11").props.height).toBe(24);
  });

  it("handles mixed zero/non-zero months and 2.0x font scale cleanly", async () => {
    const spy = jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(2.0);
    await render(
      <CashFlowBarsChart
        series={[
          { month: "2026-09", inflow: 50000, outflow: 20000, net_savings: 30000, savings_rate_pct: 60.0 },
          { month: "2026-12", inflow: 0, outflow: 0, net_savings: 0, savings_rate_pct: 0 },
        ]}
        hideAmounts={false}
      />,
    );
    expect(screen.getByText(/30,000/)).toBeTruthy();
    expect(screen.getByText(/₹\s*0/)).toBeTruthy();
    expect(screen.getByTestId("cashflow-inflow-2026-09").props.height).toBe(64);
    expect(screen.getByTestId("cashflow-outflow-2026-09").props.height).toBe(26);
    expect(screen.getByTestId("cashflow-zero-2026-12")).toBeTruthy();
    expect(screen.queryByTestId("cashflow-inflow-2026-12")).toBeNull();
    spy.mockRestore();
  });
});
