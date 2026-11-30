import React, { useEffect } from "react";
import { Stack, useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  useFonts,
  NotoSansMalayalam_400Regular,
  NotoSansMalayalam_600SemiBold,
  NotoSansMalayalam_700Bold,
} from "@expo-google-fonts/noto-sans-malayalam";
import { AppProvider } from "@/context/AppContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { isAllowedDeepLink } from "@/lib/security";

function DeepLinkGuard() {
  const router = useRouter();
  useEffect(() => {
    const sub = Linking.addEventListener("url", ({ url }) => {
      const parsed = Linking.parse(url);
      const path = `/${parsed.path || ""}`;
      if (isAllowedDeepLink(path)) {
        router.push(path as never);
      }
    });
    return () => sub.remove();
  }, [router]);
  return null;
}

export default function RootLayout() {
  useFonts({
    NotoSansMalayalam_400Regular,
    NotoSansMalayalam_600SemiBold,
    NotoSansMalayalam_700Bold,
  });

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <AppProvider>
          <DeepLinkGuard />
          <Stack screenOptions={{ headerShown: false }} />
        </AppProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
