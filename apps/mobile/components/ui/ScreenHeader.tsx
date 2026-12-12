import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Bell } from "lucide-react-native";
import { useRouter } from "expo-router";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { IconButton } from "./IconButton";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  unreadCount?: number;
  onPressBell?: () => void;
  initials?: string;
  showActions?: boolean;
  titleTestID?: string;
}

export function ScreenHeader({
  title,
  subtitle,
  unreadCount = 0,
  onPressBell,
  initials = "FL",
  showActions = true,
  titleTestID,
}: ScreenHeaderProps) {
  const router = useRouter();
  const { palette, language } = useApp();
  const titleFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const subFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;

  return (
    <View style={styles.header}>
      <View style={styles.titleWrap}>
        <Text
          testID={titleTestID}
          style={[styles.title, { color: palette.ink, fontFamily: titleFont }]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: palette.mute, fontFamily: subFont }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {showActions ? (
        <View style={styles.actions}>
          {onPressBell ? (
            <IconButton
              accessibilityLabel={
                unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"
              }
              testID="header-bell-btn"
              badgeCount={unreadCount}
              onPress={onPressBell}
              icon={<Bell size={20} color={palette.ink} strokeWidth={2} />}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open profile and settings"
            testID="header-avatar-btn"
            onPress={() => router.push("/profile")}
            style={[
              styles.avatarBtn,
              { backgroundColor: palette.accent, borderColor: palette.accent },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[styles.avatarText, { color: palette.accentInk, fontSize: 14 }]}
            >
              {initials}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: FLOAT_SPACING.md,
  },
  titleWrap: {
    flex: 1,
    flexShrink: 1,
    gap: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 28,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: FLOAT_SPACING.sm,
    flexShrink: 0,
  },
  avatarBtn: {
    minWidth: FLOAT_SPACING.minTouchTarget,
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: 24,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: FLOAT_SPACING.sm,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: "700",
    fontFamily: FLOAT_TYPOGRAPHY.displayFamily,
  },
});
