globalThis.IS_REACT_ACT_ENVIRONMENT = true;

globalThis.fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: new Headers({ "content-type": "application/json" }),
  json: async () => ({ email: true, google: false, phone: false }),
  text: async () => "{}",
}));

jest.mock("expo-secure-store", () => {
  const store = new Map();
  return {
    getItemAsync: jest.fn(async (k) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k, v) => {
      store.set(k, v);
    }),
    deleteItemAsync: jest.fn(async (k) => {
      store.delete(k);
    }),
  };
});

jest.mock("@react-native-community/netinfo", () => ({
  addEventListener: jest.fn(() => () => {}),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));

jest.mock("expo-screen-capture", () => ({
  preventScreenCaptureAsync: jest.fn(async () => {}),
  allowScreenCaptureAsync: jest.fn(async () => {}),
}));

jest.mock("@expo-google-fonts/noto-sans-malayalam", () => ({
  useFonts: () => [true],
  NotoSansMalayalam_400Regular: "NotoSansMalayalam_400Regular",
  NotoSansMalayalam_600SemiBold: "NotoSansMalayalam_600SemiBold",
  NotoSansMalayalam_700Bold: "NotoSansMalayalam_700Bold",
}));

jest.mock("@expo-google-fonts/plus-jakarta-sans", () => ({
  PlusJakartaSans_400Regular: "PlusJakartaSans_400Regular",
  PlusJakartaSans_500Medium: "PlusJakartaSans_500Medium",
  PlusJakartaSans_600SemiBold: "PlusJakartaSans_600SemiBold",
  PlusJakartaSans_700Bold: "PlusJakartaSans_700Bold",
}));

jest.mock("expo-navigation-bar", () => ({
  setStyle: jest.fn(),
  setHidden: jest.fn(),
}));

jest.mock("expo-system-ui", () => ({
  setBackgroundColorAsync: jest.fn(async () => {}),
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => {}),
  impactAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));

jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: {
      View: React.forwardRef(function ReanimatedView(props, ref) {
        return React.createElement(View, { ...props, ref });
      }),
      createAnimatedComponent: (Comp) => Comp,
    },
    useSharedValue: (init) => {
      const sv = {
        value: init,
        set(next) {
          sv.value = next;
        },
      };
      return sv;
    },
    useAnimatedStyle: (fn) => {
      try {
        return fn();
      } catch {
        return {};
      }
    },
    withRepeat: (val) => val,
    withTiming: (val) => val,
    withSpring: (val) => val,
    withDelay: (_d, val) => val,
    cancelAnimation: jest.fn(),
    Easing: {
      linear: (t) => t,
      inOut: () => (t) => t,
      out: () => (t) => t,
      cubic: (t) => t,
      ease: (t) => t,
    },
  };
});

jest.mock("lucide-react-native", () => {
  const React = require("react");
  const { View } = require("react-native");
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === "__esModule") return true;
        return function MockIcon(props) {
          return React.createElement(View, { testID: `icon-${String(prop)}`, ...props });
        };
      },
    },
  );
});
