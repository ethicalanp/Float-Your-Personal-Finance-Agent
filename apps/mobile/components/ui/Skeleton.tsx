import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { FLOAT_RADII } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

interface SkeletonProps {
  height?: number;
  width?: number | `${number}%`;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Skeleton({ height = 20, width = "100%", style, testID }: SkeletonProps) {
  const { palette } = useApp();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [pulse] = useState(() => new Animated.Value(0.6));

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.75);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.5,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, pulse]);

  return (
    <Animated.View
      testID={testID}
      style={[
        styles.bar,
        {
          height,
          width,
          backgroundColor: palette.cardSoft,
          borderWidth: 1,
          borderColor: palette.cardLine,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  bar: {
    borderRadius: FLOAT_RADII.sm,
  },
});
