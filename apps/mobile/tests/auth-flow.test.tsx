import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { ApiError } from "@float/api-client";
import { AppProvider } from "@/context/AppContext";
import LoginScreen from "@/app/login";
import * as apiModule from "@/lib/api";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn(), back: jest.fn() }),
}));

describe("Mobile Auth Flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows friendly error with request_id on wrong password and hides disabled OAuth/phone buttons", async () => {
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: {
        getCapabilities: jest.fn().mockResolvedValue({ email: true, google: false, phone: false }),
        login: jest.fn().mockRejectedValue(
          new ApiError(401, { error: { code: "UNAUTHORIZED", message: "Invalid credentials", request_id: "req-login-1" } }),
        ),
      },
    } as any);

    await render(
      <AppProvider>
        <LoginScreen />
      </AppProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("login-email")).toBeTruthy());
    expect(screen.queryByTestId("login-google")).toBeNull();
    expect(screen.queryByTestId("login-phone")).toBeNull();

    await fireEvent.changeText(screen.getByTestId("login-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("login-password"), "WrongPass123!");
    await fireEvent.press(screen.getByTestId("login-submit"));

    await waitFor(() => expect(screen.getByTestId("login-error")).toHaveTextContent(/req-login-1/));
  });

  it("stores access & refresh tokens in SecureStore and navigates to Home on login", async () => {
    jest.spyOn(apiModule, "getMobileApiClient").mockReturnValue({
      auth: {
        getCapabilities: jest.fn().mockResolvedValue({ email: true, google: true, phone: true }),
        login: jest.fn().mockResolvedValue({
          access_token: "acc-123",
          refresh_token: "ref-456",
          token_type: "bearer",
          user_id: "u-1",
          email: "user@example.com",
          full_name: "Tester",
        }),
      },
    } as any);

    await render(
      <AppProvider>
        <LoginScreen />
      </AppProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("login-google")).toBeTruthy());
    expect(screen.getByTestId("login-phone")).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId("login-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("login-password"), "CorrectPass123!");
    await fireEvent.press(screen.getByTestId("login-submit"));

    await waitFor(() => expect(SecureStore.setItemAsync).toHaveBeenCalledWith("float_access_token", "acc-123"));
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("float_refresh_token", "ref-456");
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/home");
  });
});
