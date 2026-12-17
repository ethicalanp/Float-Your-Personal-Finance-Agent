import React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { OfflineBanner } from "@/components/OfflineBanner";

interface ScreenProps {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboardAvoiding?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}

export function Screen({
  children,
  scroll = true,
  edges = ["top"],
  refreshing = false,
  onRefresh,
  keyboardAvoiding = false,
  contentStyle,
}: ScreenProps) {
  const { palette } = useApp();

  const inner = scroll ? (
    <ScrollView
      contentContainerStyle={[styles.scrollContent, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.accent} /> : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    children
  );

  const wrapped = keyboardAvoiding ? (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "android" ? 24 : 0}
    >
      {inner}
    </KeyboardAvoidingView>
  ) : (
    inner
  );

  return (
    <SafeAreaView edges={edges} style={[styles.safe, { backgroundColor: palette.bg }]}>
      <OfflineBanner />
      {wrapped}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    padding: FLOAT_SPACING.lg,
    gap: FLOAT_SPACING.lg,
    paddingBottom: FLOAT_SPACING.xxl,
  },
});
