import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Home, Landmark, PieChart, ShieldCheck } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SHADOWS, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { FloatMascot } from "@/components/FloatMascot";

export default function TabsLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { palette, t, isAuthenticated, ready, language } = useApp();
  const [hasUnreadInsights, setHasUnreadInsights] = useState(true);

  useEffect(() => {
    if (ready && !isAuthenticated) {
      router.replace("/login");
    }
  }, [ready, isAuthenticated, router]);

  const labelFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.bodySemiBoldFamily;

  return (
    <Tabs
      screenListeners={{
        tabPress: () => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        },
      }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.mute,
        tabBarStyle: {
          backgroundColor: palette.card,
          borderTopColor: palette.cardLine,
          minHeight: 64 + insets.bottom,
          paddingBottom: Math.max(8, insets.bottom),
          paddingTop: 6,
        },
        tabBarItemStyle: {
          minHeight: FLOAT_SPACING.minTouchTarget,
          paddingHorizontal: 0,
        },
        tabBarLabelStyle: {
          fontFamily: labelFont,
          fontSize: 11,
          fontWeight: "600",
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t.tabs.home,
          tabBarAccessibilityLabel: t.tabs.home,
          tabBarIcon: ({ color, focused }) => (
            <Home
              size={22}
              color={color}
              fill={focused ? color : "none"}
              fillOpacity={focused ? 0.16 : 0}
              strokeWidth={focused ? 2.4 : 1.8}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="plan"
        options={{
          title: t.tabs.plan,
          tabBarAccessibilityLabel: t.tabs.plan,
          tabBarIcon: ({ color, focused }) => (
            <PieChart
              size={22}
              color={color}
              fill={focused ? color : "none"}
              fillOpacity={focused ? 0.16 : 0}
              strokeWidth={focused ? 2.4 : 1.8}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        listeners={{
          tabPress: () => setHasUnreadInsights(false),
        }}
        options={{
          title: t.tabs.chat,
          tabBarAccessibilityLabel: "Float.ai Assistant",
          tabBarIcon: ({ focused }) => (
            <View
              testID="tab-center-buoy"
              style={[
                styles.centerBuoy,
                FLOAT_SHADOWS.md,
                {
                  backgroundColor: palette.card,
                  borderColor: focused ? palette.accent : palette.ocean,
                },
              ]}
            >
              <FloatMascot state="idle" size="sm" />
              {hasUnreadInsights && !focused && (
                <View
                  testID="chat-unread-dot"
                  style={[styles.unreadDot, { backgroundColor: palette.accent, borderColor: palette.card }]}
                />
              )}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="protect"
        options={{
          title: t.tabs.protect,
          tabBarAccessibilityLabel: t.tabs.protect,
          tabBarIcon: ({ color, focused }) => (
            <ShieldCheck
              size={22}
              color={color}
              fill={focused ? color : "none"}
              fillOpacity={focused ? 0.16 : 0}
              strokeWidth={focused ? 2.4 : 1.8}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="borrow"
        options={{
          title: t.tabs.borrow,
          tabBarAccessibilityLabel: t.tabs.borrow,
          tabBarIcon: ({ color, focused }) => (
            <Landmark
              size={22}
              color={color}
              fill={focused ? color : "none"}
              fillOpacity={focused ? 0.16 : 0}
              strokeWidth={focused ? 2.4 : 1.8}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  centerBuoy: {
    width: 50,
    height: 50,
    borderRadius: FLOAT_RADII.pill,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
    marginTop: -14,
  },
  unreadDot: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 10,
    height: 10,
    borderRadius: FLOAT_RADII.pill,
    borderWidth: 1.5,
  },
});
