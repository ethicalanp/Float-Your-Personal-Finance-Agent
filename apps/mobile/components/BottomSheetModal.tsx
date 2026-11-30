import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function BottomSheetModal({ visible, title, onClose, children }: BottomSheetModalProps) {
  const { palette } = useApp();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: palette.ink }]}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Close ${title}`}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <Text style={[styles.closeText, { color: palette.accent }]}>Done</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: {
    maxHeight: "80%",
    borderTopLeftRadius: FLOAT_RADII.lg,
    borderTopRightRadius: FLOAT_RADII.lg,
    borderTopWidth: 1,
    padding: FLOAT_SPACING.lg,
  },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  title: { fontSize: 17, fontWeight: "700" },
  closeBtn: { minHeight: FLOAT_SPACING.minTouchTarget, minWidth: FLOAT_SPACING.minTouchTarget, justifyContent: "center", alignItems: "flex-end" },
  closeText: { fontSize: 15, fontWeight: "600" },
  content: { gap: 12, paddingBottom: 24 },
});
