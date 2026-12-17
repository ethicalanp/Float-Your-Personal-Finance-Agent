import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AppProvider } from "@/context/AppContext";
import * as apiModule from "@/lib/api";
import ChatScreen from "@/app/(tabs)/chat";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useSegments: () => ["(tabs)", "chat"],
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

describe("Slice 3 — Float.ai chat parity", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders open_screen and draft_card actions and confirms draft via authenticated endpoint", async () => {
    const createGoal = jest.fn().mockResolvedValue({ goals: [] });
    const chat = jest.fn().mockResolvedValue({
      status: "success",
      answer: "Here is a goal draft for your emergency fund.",
      actions: [
        { type: "open_screen", route_key: "goals", label: "Open Goals" },
        {
          type: "draft_card",
          draft_kind: "goal",
          title: "Emergency Goal Draft",
          summary: "₹50,000 target by 2027-06-01",
          payload: { name: "Emergency Fund", target_amount_paise: 5000000, target_date: "2027-06-01" },
        },
      ],
      citations: [],
    });

    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: {
        getCapabilities: jest.fn().mockResolvedValue({ email: true, google: false, phone: false }),
        getProfile: jest.fn().mockResolvedValue({ consent: { ai_data_processing_consent: true } }),
      },
      assistant: { chat },
      plan: { createGoal },
    } as never);

    const { findByTestId, findByText } = await render(
      <AppProvider>
        <ChatScreen />
      </AppProvider>
    );

    const input = await findByTestId("chat-input");
    await fireEvent.changeText(input, "Ente emergency fund plan cheyyanam");
    await fireEvent.press(await findByTestId("chat-send-btn"));

    await findByText("Open Goals");
    await fireEvent.press(await findByText("Open Goals"));
    expect(mockPush).toHaveBeenCalledWith("/plan/goals");

    await fireEvent.press(await findByTestId("confirm-draft-1"));
    await waitFor(() => expect(createGoal).toHaveBeenCalled());
  });
});
