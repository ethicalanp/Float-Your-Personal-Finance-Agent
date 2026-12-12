import React, { useEffect, useMemo } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { X } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { MOTION_DURATION, MOTION_SPRING } from "@/lib/motion";

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function Sheet({ visible, title, onClose, children }: SheetProps) {
  const { palette, language, reduceMotion } = useApp();
  const titleFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const translateY = useSharedValue(visible ? 0 : 280);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (visible) {
      if (reduceMotion) {
        translateY.value = 0;
        backdropOpacity.value = 1;
      } else {
        translateY.value = 260;
        backdropOpacity.value = 0;
        translateY.value = withSpring(0, MOTION_SPRING.sheet);
        backdropOpacity.value = withTiming(1, { duration: MOTION_DURATION.fast });
      }
    }
  }, [visible, reduceMotion, translateY, backdropOpacity]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) translateY.set(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 90 || g.vy > 0.8) {
            onClose();
          } else {
            translateY.set(reduceMotion ? 0 : withSpring(0, MOTION_SPRING.snappy));
          }
        },
      }),
    [onClose, reduceMotion, translateY]
  );

  const sheetAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? "none" : "fade"} onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdropWrap}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Animated.View style={[styles.backdrop, backdropAnimStyle]}>
          <Pressable style={styles.backdropDismiss} onPress={onClose} accessibilityLabel="Dismiss sheet" />
          <Animated.View
            style={[
              styles.sheet,
              { backgroundColor: palette.card, borderColor: palette.cardLine },
              sheetAnimStyle,
            ]}
          >
            <View {...panResponder.panHandlers} style={styles.handleWrap}>
              <View style={[styles.handle, { backgroundColor: palette.cardLine }]} />
            </View>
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
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdropWrap: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(8, 20, 24, 0.55)",
    justifyContent: "flex-end",
  },
  backdropDismiss: { flex: 1 },
  sheet: {
    maxHeight: "88%",
    borderTopLeftRadius: FLOAT_RADII.lg,
    borderTopRightRadius: FLOAT_RADII.lg,
    borderWidth: 1,
    paddingHorizontal: FLOAT_SPACING.lg,
    paddingTop: FLOAT_SPACING.sm,
    paddingBottom: FLOAT_SPACING.xxl,
    gap: FLOAT_SPACING.md,
  },
  handleWrap: { alignItems: "center", paddingVertical: 6 },
  handle: { width: 40, height: 4, borderRadius: 2 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: FLOAT_SPACING.sm,
  },
  title: { fontSize: 18, fontWeight: "700", flexShrink: 1 },
  closeBtn: {
    minWidth: FLOAT_SPACING.minTouchTarget,
    minHeight: FLOAT_SPACING.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { gap: FLOAT_SPACING.md, paddingBottom: FLOAT_SPACING.md },
});
