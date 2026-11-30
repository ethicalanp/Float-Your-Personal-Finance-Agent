import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useApp } from "@/context/AppContext";
import { FloatMascot } from "@/components/FloatMascot";

export default function SplashIndex() {
  const { ready, onboardingDone, isAuthenticated, palette } = useApp();

  if (!ready) {
    return (
      <View style={[styles.center, { backgroundColor: palette.bg }]} testID="splash-screen">
        <FloatMascot state="idle" size="lg" />
        <Text style={[styles.brand, { color: palette.ink }]}>Float</Text>
        <ActivityIndicator color={palette.accent} style={styles.spinner} />
      </View>
    );
  }

  if (!onboardingDone) return <Redirect href="/onboarding" />;
  if (!isAuthenticated) return <Redirect href="/login" />;
  return <Redirect href="/(tabs)/home" />;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 12 },
  brand: { fontSize: 28, fontWeight: "700" },
  spinner: { marginTop: 8 },
});
