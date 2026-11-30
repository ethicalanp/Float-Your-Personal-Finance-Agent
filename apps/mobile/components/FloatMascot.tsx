import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing } from "react-native";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";
import { useApp } from "@/context/AppContext";

export type MascotState = "idle" | "thinking" | "happy" | "alert";

interface FloatMascotProps {
  state?: MascotState;
  size?: "sm" | "md" | "lg";
  label?: string;
}

export function FloatMascot({ state = "idle", size = "md", label }: FloatMascotProps) {
  const { palette } = useApp();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [floatAnim] = useState(() => new Animated.Value(0));
  const px = size === "sm" ? 28 : size === "lg" ? 64 : 38;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (reduceMotion || (state !== "idle" && state !== "thinking")) {
      floatAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: state === "idle" ? -3 : 1,
          duration: state === "idle" ? 1600 : 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: state === "idle" ? 1600 : 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, state, floatAnim]);

  const strokeColor =
    state === "alert" ? palette.warn : state === "happy" ? palette.ok : palette.accent;
  const defaultLabel =
    state === "thinking"
      ? "Float.ai is thinking"
      : state === "alert"
      ? "Float.ai scam alert warning"
      : state === "happy"
      ? "Float.ai mascot smiling"
      : "Float.ai mascot";

  const animStyle =
    state === "idle"
      ? { transform: [{ translateY: floatAnim }] }
      : state === "thinking"
      ? { opacity: floatAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] }) }
      : undefined;

  return (
    <Animated.View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label || defaultLabel}
      testID={`float-mascot-${state}`}
      style={animStyle}
    >
      <Svg width={px} height={px} viewBox="0 0 48 48" fill="none">
        <Circle cx={24} cy={24} r={21} fill={palette.soft} stroke={palette.line} strokeWidth={1.5} />
        {state === "alert" && (
          <Circle
            cx={24}
            cy={24}
            r={22.5}
            stroke={strokeColor}
            strokeWidth={2}
            strokeDasharray="4 3"
          />
        )}
        <Ellipse cx={24} cy={36} rx={12} ry={3.5} fill={strokeColor} opacity={0.28} />
        <Ellipse cx={24} cy={25} rx={12} ry={9} fill={strokeColor} opacity={0.92} />
        <Ellipse cx={24} cy={14.5} rx={6} ry={2.6} fill={strokeColor} />
        {state === "thinking" ? (
          <>
            <Circle cx={19.5} cy={24.5} r={1.4} fill={palette.bg} />
            <Circle cx={24} cy={24.5} r={1.4} fill={palette.bg} />
            <Circle cx={28.5} cy={24.5} r={1.4} fill={palette.bg} />
          </>
        ) : state === "alert" ? (
          <>
            <Circle cx={19.5} cy={23.5} r={1.5} fill={palette.bg} />
            <Circle cx={28.5} cy={23.5} r={1.5} fill={palette.bg} />
            <Path d="M21 28.5 L24 26 L27 28.5" stroke={palette.bg} strokeWidth={1.8} strokeLinecap="round" />
          </>
        ) : (
          <>
            <Circle cx={19.5} cy={23.5} r={1.5} fill={palette.bg} />
            <Circle cx={28.5} cy={23.5} r={1.5} fill={palette.bg} />
            <Path
              d={state === "happy" ? "M19.5 26.8 Q24 30.8 28.5 26.8" : "M20.5 27.2 Q24 29.4 27.5 27.2"}
              stroke={palette.bg}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
          </>
        )}
      </Svg>
    </Animated.View>
  );
}
