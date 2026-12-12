import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

import { AppProvider } from "@/context/AppContext";
import { AddCashSheet } from "@/components/AddCashSheet";
import { CashFlowBarsChart, CategoryBreakdownBars } from "@/components/CompactCharts";
import { StatementUploadCard } from "@/components/StatementUploadCard";
import BorrowTabScreen from "@/app/(tabs)/borrow";

const mockGetDocumentAsync = jest.fn();
jest.mock("expo-document-picker", () => ({
  getDocumentAsync: (...args: unknown[]) => mockGetDocumentAsync(...args),
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn().mockResolvedValue(undefined),
  impactAsync: jest.fn().mockResolvedValue(undefined),
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

const mockCreateTransaction = jest.fn();
const mockUploadStatementFile = jest.fn();
const mockGetAccounts = jest.fn();
const mockBorrowAssess = jest.fn();

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getMobileApiClient: () => ({
    auth: {
      getCapabilities: jest.fn().mockResolvedValue({ google_enabled: false, phone_otp_enabled: false }),
    },
    plan: {
      getAccounts: (...args: unknown[]) => mockGetAccounts(...args),
      createTransaction: (...args: unknown[]) => mockCreateTransaction(...args),
      uploadStatementFile: (...args: unknown[]) => mockUploadStatementFile(...args),
    },
    borrow: {
      assess: (...args: unknown[]) => mockBorrowAssess(...args),
    },
  }),
}));

describe("Mobile Cash, Upload, Charts & Borrow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAccounts.mockResolvedValue([{ id: "acc-1", name: "Cash Wallet" }]);
  });

  it("AddCashSheet enters amount via keypad, validates, and calls createTransaction", async () => {
    mockCreateTransaction.mockResolvedValue({
      id: "tx-1",
      account_id: "acc-1",
      date: "2026-12-02T09:00:00+05:30",
      amount: 150,
      transaction_type: "debit",
      category: "Groceries",
      description: "Milk",
      source: "manual",
    });
    const onSaved = jest.fn();

    await render(
      <AppProvider>
        <AddCashSheet
          visible={true}
          onClose={jest.fn()}
          accounts={[{ id: "acc-1", name: "Cash Wallet", account_type: "savings", institution_name: "Cash", currency: "INR" } as never]}
          categories={[{ id: null, name: "Groceries", bucket: "needs", is_custom: false, is_archived: false }]}
          recentCategories={["Groceries"]}
          onSaved={onSaved}
        />
      </AppProvider>
    );

    await waitFor(() => expect(screen.getByTestId("keypad-1")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("keypad-1"));
    await fireEvent.press(screen.getByTestId("keypad-5"));
    await fireEvent.press(screen.getByTestId("keypad-0"));
    await fireEvent.changeText(screen.getByTestId("cash-note-input"), "Milk");
    await fireEvent.press(screen.getByText("Save"));

    await waitFor(() => {
      expect(mockCreateTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          account_id: "acc-1",
          amount: 150,
          transaction_type: "debit",
          category: "Groceries",
          description: "Milk",
          payment_mode: "cash",
        })
      );
      expect(onSaved).toHaveBeenCalled();
    });
  });

  it("StatementUploadCard rejects XLSX with 415 guidance and uploads PDF", async () => {
    mockGetDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///tmp/stmt.xlsx", name: "stmt.xlsx", size: 2048 }],
    });

    await render(
      <AppProvider>
        <StatementUploadCard />
      </AppProvider>
    );
    await waitFor(() => expect(screen.getByText("Pick PDF or CSV Statement")).toBeTruthy());
    await fireEvent.press(screen.getByText("Pick PDF or CSV Statement"));
    await waitFor(() => expect(screen.getByText(/XLSX uploads are not supported yet/i)).toBeTruthy());

    mockGetDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///tmp/stmt.pdf", name: "stmt.pdf", size: 4096, mimeType: "application/pdf" }],
    });
    mockUploadStatementFile.mockResolvedValueOnce({
      import_id: "imp-1",
      total_parsed: 5,
      imported_count: 4,
      duplicates_skipped: 1,
    });

    await fireEvent.press(screen.getByText("Pick PDF or CSV Statement"));
    await waitFor(() => expect(screen.getByText(/Imported 4 transaction\(s\)/i)).toBeTruthy());
    expect(screen.getByText(/Duplicates skipped: 1/i)).toBeTruthy();
  });

  it("CompactCharts render cash-flow and category bars", async () => {
    await render(
      <AppProvider>
        <CashFlowBarsChart
          series={[{ month: "2026-12", inflow: 50000, outflow: 12000, net_savings: 38000 }]}
          hideAmounts={false}
        />
        <CategoryBreakdownBars
          categories={[{ category: "Groceries", total_amount: 4500, count: 3 }]}
          hideAmounts={false}
        />
      </AppProvider>
    );
    await waitFor(() => expect(screen.getByTestId("mobile-cashflow-chart")).toBeTruthy());
    expect(screen.getByTestId("mobile-category-chart")).toBeTruthy();
    expect(screen.getByText("Groceries")).toBeTruthy();
  });

  it("BorrowTabScreen renders FactorItem objects, mode, model_version, and indicative readiness disclaimer", async () => {
    mockBorrowAssess.mockResolvedValue({
      id: "b-1",
      user_id: "u-1",
      mode: "rules",
      model_version: "rules-v1.0.0",
      feature_version: "v1.0.0",
      default_probability: 0.2,
      readiness_band: "Tier 2 - Moderate",
      top_factors: [],
      positive_factors: [
        {
          feature: "savings_rate",
          label: "Healthy Savings Rate",
          value: 0.25,
          impact: -0.1,
          direction: "positive",
          description: "Your monthly savings rate is 25%.",
        },
      ],
      negative_factors: [],
      recommendations: [],
      input_features: {},
      legal_disclaimer: "Indicative readiness only. Not a credit score or loan approval.",
      created_at: "2026-12-01T10:00:00Z",
    });

    await render(
      <AppProvider>
        <BorrowTabScreen />
      </AppProvider>
    );
    await waitFor(() => expect(screen.getByText(/Mode: rules/i)).toBeTruthy());
    expect(screen.getByText("rules-v1.0.0")).toBeTruthy();
    expect(screen.getByText(/Healthy Savings Rate/i)).toBeTruthy();
    expect(screen.getAllByText(/Indicative readiness only/i).length).toBeGreaterThanOrEqual(2);
  });
});
