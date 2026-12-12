import { BackHandler, Platform, ToastAndroid } from "react-native";
import { createRootTabBackHandler } from "@/app/(tabs)/_layout";

jest.mock("expo-router", () => ({
  Tabs: Object.assign(() => null, { Screen: () => null }),
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn() }),
  useSegments: () => ["(tabs)", "home"],
}));

describe("Root tab Android Back handler", () => {
  it("shows toast on first back press on root tab, exits on second press within 2s, and delegates on nested screens", () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    const toastSpy = jest.spyOn(ToastAndroid, "show").mockImplementation(() => {});
    const exitSpy = jest.spyOn(BackHandler, "exitApp").mockImplementation(() => {});

    let now = 1000;
    const onBack = createRootTabBackHandler({
      isRootTab: () => true,
      getExitToast: () => "Press back again to exit",
      now: () => now,
    });

    // First press: handled (returns true), shows toast, does not exit
    expect(onBack()).toBe(true);
    expect(toastSpy).toHaveBeenCalledWith("Press back again to exit", ToastAndroid.SHORT);
    expect(exitSpy).not.toHaveBeenCalled();

    // Second press within 2000ms: exits app
    now = 1800;
    expect(onBack()).toBe(true);
    expect(exitSpy).toHaveBeenCalledTimes(1);

    // Nested screen: returns false so normal stack back runs
    const onNestedBack = createRootTabBackHandler({
      isRootTab: () => false,
      getExitToast: () => "Press back again to exit",
      now: () => now,
    });
    expect(onNestedBack()).toBe(false);

    toastSpy.mockRestore();
    exitSpy.mockRestore();
    Object.defineProperty(Platform, "OS", { value: originalOS, configurable: true });
  });
});
