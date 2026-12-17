import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { Chip } from "./Chip";

interface ListRowProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  badgeLabel?: string;
  onPress?: () => void;
  testID?: string;
}

export function ListRow({
  title,
  description,
  icon,
  badgeLabel,
  onPress,
  testID,
}: ListRowProps) {
  const { palette, language } = useApp();
  const titleFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.bodySemiBoldFamily;
  const descFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;

  const content = (
    <View style={[styles.row, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
      {icon ? (
        <View style={[styles.iconBox, { backgroundColor: palette.oceanSoft }]}>{icon}</View>
      ) : null}
      <View style={styles.textWrap}>
        <Text style={[styles.title, { color: palette.cardInk, fontFamily: titleFont }]}>{title}</Text>
        {description ? (
          <Text style={[styles.desc, { color: palette.cardMute, fontFamily: descFont }]}>
            {description}
          </Text>
        ) : null}
      </View>
      <View style={styles.trailing}>
        {badgeLabel ? <Chip label={badgeLabel} tone="ocean" /> : null}
        {onPress && !badgeLabel ? <ChevronRight size={18} color={palette.cardMute} /> : null}
      </View>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        testID={testID}
        onPress={onPress}
      >
        {content}
      </Pressable>
    );
  }

  return <View testID={testID}>{content}</View>;
}

const styles = StyleSheet.create({
  row: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    padding: FLOAT_SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    gap: FLOAT_SPACING.md,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: FLOAT_RADII.sm,
    justifyContent: "center",
    alignItems: "center",
    flexShrink: 0,
  },
  textWrap: {
    flex: 1,
    flexShrink: 1,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 20,
  },
  desc: {
    fontSize: 13,
    lineHeight: 18,
  },
  trailing: {
    flexShrink: 0,
    alignItems: "flex-end",
    justifyContent: "center",
  },
});
