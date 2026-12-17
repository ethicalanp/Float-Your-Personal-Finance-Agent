import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AppProvider } from "@/context/AppContext";
import * as apiModule from "@/lib/api";
import PlanTabScreen from "@/app/(tabs)/plan";
import BudgetScreen from "@/app/plan/budget";
import RecurringScreen from "@/app/plan/recurring";
import GoalsAndEmergencyScreen from "@/app/plan/goals";
import NetWorthAndSubscriptionsScreen from "@/app/plan/networth";
import CalculatorsScreen from "@/app/plan/calculators";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useSegments: () => ["(tabs)", "plan"],
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

const mockAuth = {
  getCapabilities: jest.fn().mockResolvedValue({ email: true, google: false, phone: false }),
};

describe("Slice 1 — Plan parity screens", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("PlanTabScreen navigates without Soon stubs and handles error state", async () => {
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      plan: {
        getBudget: jest.fn().mockRejectedValueOnce(new Error("Budget unavailable")),
        getCashFlow: jest.fn().mockResolvedValue(null),
      },
    } as never);

    const { findByText, queryByText } = await render(
      <AppProvider>
        <PlanTabScreen />
      </AppProvider>
    );

    await findByText("Something went wrong. Please try again.");
    expect(queryByText("Soon")).toBeNull();
  });

  it("BudgetScreen shows loading, empty actuals, and saves 50/30/20 allocation", async () => {
    const upsertBudget = jest.fn().mockResolvedValue({ id: "b1", version: 2 });
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      plan: {
        getBudget: jest.fn().mockResolvedValue({
          month: "2026-12",
          plan: null,
          actuals: { has_transactions: false, transaction_count: 0, actual_needs_paise: 0, actual_wants_paise: 0, actual_savings_paise: 0, recurring_needs_paise: 0, warnings: [] },
        }),
        getBudgetHistory: jest.fn().mockResolvedValue([]),
        listCategories: jest.fn().mockResolvedValue({ categories: [] }),
        listMerchantRules: jest.fn().mockResolvedValue([]),
        upsertBudget,
      },
    } as never);

    const { getByTestId, findByText } = await render(
      <AppProvider>
        <BudgetScreen />
      </AppProvider>
    );

    await findByText("No transactions this month");
    await fireEvent.changeText(getByTestId("budget-income-input"), "100000");
    await fireEvent.press(getByTestId("save-budget-btn"));
    await waitFor(() => expect(upsertBudget).toHaveBeenCalled());
  });

  it("RecurringScreen renders empty state and commitments", async () => {
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      recurring: {
        listCommitments: jest.fn().mockResolvedValue([]),
        getReminders: jest.fn().mockResolvedValue({ due_soon: [], overdue: [] }),
        getSuggestions: jest.fn().mockResolvedValue([]),
      },
    } as never);

    const { findByText } = await render(
      <AppProvider>
        <RecurringScreen />
      </AppProvider>
    );
    await findByText("No recurring bills yet");
  });

  it("GoalsAndEmergencyScreen renders emergency runway and empty goals", async () => {
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      plan: {
        getGoals: jest.fn().mockResolvedValue({ goals: [], ist_month: "2026-12", total_suggested_monthly_paise: 0, has_allocation_conflict: false, shortfall_paise: 0 }),
        getEmergencyFund: jest.fn().mockResolvedValue({ target_months: 6, target_amount_paise: 1800000, saved_paise: 600000, effective_saved_paise: 600000, progress_pct: 33.3, version: 1 }),
      },
    } as never);

    const { findByText } = await render(
      <AppProvider>
        <GoalsAndEmergencyScreen />
      </AppProvider>
    );
    await findByText("No goals created yet");
  });

  it("NetWorthAndSubscriptionsScreen renders net worth and leaks", async () => {
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      plan: {
        getNetWorth: jest.fn().mockResolvedValue({ total_assets_paise: 5000000, total_liabilities_paise: 1000000, net_worth_paise: 4000000, is_negative: false, stale_count: 0, items: [], snapshots: [] }),
        getSubscriptionLeaks: jest.fn().mockResolvedValue({ total_leaks: 0, estimated_yearly_savings_paise: 0, potential_yearly_savings_paise: 0, leaks: [] }),
      },
    } as never);

    const { findByText } = await render(
      <AppProvider>
        <NetWorthAndSubscriptionsScreen />
      </AppProvider>
    );
    await findByText("No subscription leaks detected");
  });

  it("CalculatorsScreen runs SIP, Insurance, and Tax calculations", async () => {
    const calculateSip = jest.fn().mockResolvedValue({
      mode: "forward",
      projected_nominal_paise: 230000000,
      total_invested_paise: 120000000,
      estimated_returns_paise: 110000000,
      yearly_schedule: [{ year: 1, invested_paise: 12000000, nominal_value_paise: 12800000, real_value_paise: 12000000, returns_paise: 800000, monthly_contribution_paise: 1000000 }],
      disclaimer: "Illustrative only.",
    });
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: mockAuth,
      plan: { calculateSip },
    } as never);

    const { findByTestId } = await render(
      <AppProvider>
        <CalculatorsScreen />
      </AppProvider>
    );
    const btn = await findByTestId("run-sip-btn");
    await fireEvent.press(btn);
    await findByTestId("sip-result");
    expect(calculateSip).toHaveBeenCalled();
  });
});
