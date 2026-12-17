import React, { useEffect } from "react";
import { Platform } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import * as NavigationBar from "expo-navigation-bar";
import * as SystemUI from "expo-system-ui";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  useFonts,
  NotoSansMalayalam_400Regular,
  NotoSansMalayalam_600SemiBold,
  NotoSansMalayalam_700Bold,
} from "@expo-google-fonts/noto-sans-malayalam";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { DARK_PALETTE } from "@float/ui-tokens";
import { AppProvider, useApp } from "@/context/AppContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { UpdateRequiredScreen } from "@/components/UpdateRequiredScreen";
import { isAllowedDeepLink } from "@/lib/security";

function DeepLinkGuard() {
  const router = useRouter();
  useEffect(() => {
    const sub = Linking.addEventListener("url", ({ url }) => {
      const parsed = Linking.parse(url);
      const path = `/${parsed.path || ""}`;
      if (isAllowedDeepLink(path)) {
        const params = parsed.queryParams && Object.keys(parsed.queryParams).length > 0 ? parsed.queryParams : undefined;
        router.push((params ? { pathname: path, params } : path) as never);
      }
    });
    return () => sub.remove();
  }, [router]);
  return null;
}

function AppGate({ children }: { children: React.ReactNode }) {
  const { updateRequired } = useApp();
  if (updateRequired) {
    return <UpdateRequiredScreen />;
  }
  return <>{children}</>;
}

function SystemBarsSync() {
  const { palette } = useApp();
  const isDark = palette.bg === DARK_PALETTE.bg;

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(palette.bg).catch(() => { });
    if (Platform.OS === "android") {
      NavigationBar.setStyle(isDark ? "light" : "dark");
    }
  }, [palette.bg, isDark]);

  return <StatusBar style={isDark ? "light" : "dark"} />;
}

export default function RootLayout() {
  useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    NotoSansMalayalam_400Regular,
    NotoSansMalayalam_600SemiBold,
    NotoSansMalayalam_700Bold,
  });

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <AppProvider>
          <SystemBarsSync />
          <DeepLinkGuard />
          <AppGate>
            <Stack screenOptions={{ headerShown: false }} />
          </AppGate>
        </AppProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
