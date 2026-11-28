import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { FloatMascot } from "@/components/FloatMascot";

export default function TabsLayout() {
  const router = useRouter();
  const { palette, t, isAuthenticated, ready } = useApp();

  useEffect(() => {
    if (ready && !isAuthenticated) {
      router.replace("/login");
    }
  }, [ready, isAuthenticated, router]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.mute,
        tabBarStyle: {
          backgroundColor: palette.card,
          borderTopColor: palette.cardLine,
          minHeight: 64,
          paddingBottom: 6,
          paddingTop: 6,
        },
        tabBarItemStyle: { minHeight: FLOAT_SPACING.minTouchTarget },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t.tabs.home, tabBarAccessibilityLabel: t.tabs.home }} />
      <Tabs.Screen name="plan" options={{ title: t.tabs.plan, tabBarAccessibilityLabel: t.tabs.plan }} />
      <Tabs.Screen
        name="chat"
        options={{
          title: t.tabs.chat,
          tabBarAccessibilityLabel: "Float.ai Assistant",
          tabBarIcon: ({ focused }) => (
            <View style={[styles.centerBuoy, { backgroundColor: palette.card, borderColor: focused ? palette.accent : palette.line }]}>
              <FloatMascot state={focused ? "happy" : "idle"} size="sm" />
            </View>
          ),
        }}
      />
      <Tabs.Screen name="protect" options={{ title: t.tabs.protect, tabBarAccessibilityLabel: t.tabs.protect }} />
      <Tabs.Screen name="borrow" options={{ title: t.tabs.borrow, tabBarAccessibilityLabel: t.tabs.borrow }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  centerBuoy: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    marginTop: -12,
  },
});
