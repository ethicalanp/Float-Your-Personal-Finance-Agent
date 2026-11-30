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
