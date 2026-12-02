import React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { X } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function Sheet({ visible, title, onClose, children }: SheetProps) {
  const { palette, language } = useApp();
  const titleFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={[styles.sheet, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: palette.cardInk, fontFamily: titleFont }]}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close sheet"
              onPress={onClose}
              style={styles.closeBtn}
            >
              <X size={20} color={palette.cardMute} strokeWidth={2.2} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(8, 20, 24, 0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "85%",
    borderTopLeftRadius: FLOAT_RADII.lg,
    borderTopRightRadius: FLOAT_RADII.lg,
    borderWidth: 1,
    padding: FLOAT_SPACING.lg,
    paddingBottom: FLOAT_SPACING.xxl,
    gap: FLOAT_SPACING.md,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: FLOAT_SPACING.sm,
  },
  title: {
    flex: 1,
    flexShrink: 1,
    fontSize: 18,
    fontWeight: "700",
  },
  closeBtn: {
    minWidth: FLOAT_SPACING.minTouchTarget,
    minHeight: FLOAT_SPACING.minTouchTarget,
    justifyContent: "center",
    alignItems: "center",
  },
  body: {
    gap: FLOAT_SPACING.md,
    paddingBottom: FLOAT_SPACING.md,
  },
});
