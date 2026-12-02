import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, Text, type TextStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

export const MOTION_DURATION = {
  instant: 90,
  fast: 160,
  normal: 260,
  slow: 420,
} as const;

export const MOTION_SPRING = {
  snappy: { damping: 18, stiffness: 260, mass: 0.9 },
  gentle: { damping: 20, stiffness: 170, mass: 1 },
  sheet: { damping: 24, stiffness: 240, mass: 0.95 },
} as const;

export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => {
        if (mounted) setReduceMotion(Boolean(val));
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (val) => {
      if (mounted) setReduceMotion(Boolean(val));
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return reduceMotion;
}

export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      setActive(state === "active");
    });
    return () => sub.remove();
  }, []);

  return active;
}

interface AnimatedNumberProps {
  value: number;
  formatter?: (n: number) => string;
  style?: TextStyle | TextStyle[];
  testID?: string;
}

export function AnimatedNumber({ value, formatter, style, testID }: AnimatedNumberProps) {
  const reduceMotion = useReduceMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (reduceMotion) {
      prevRef.current = value;
      return;
    }
    const start = prevRef.current;
    const diff = value - start;
    if (Math.abs(diff) < 0.01) {
      return;
    }
    const startTime = Date.now();
    const duration = MOTION_DURATION.normal;
    let rafId = 0;
    const tick = () => {
      const elapsed = Date.now() - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(start + diff * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = value;
        setDisplay(value);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, reduceMotion]);

  const shownValue = reduceMotion ? value : display;
  const text = formatter ? formatter(shownValue) : String(Math.round(shownValue));
  return (
    <Text style={style} testID={testID}>
      {text}
    </Text>
  );
}

interface StaggeredEntranceProps {
  index?: number;
  children: React.ReactNode;
}

export function StaggeredEntrance({ index = 0, children }: StaggeredEntranceProps) {
  const reduceMotion = useReduceMotion();
  const hasAnimated = useRef(false);
  const opacity = useSharedValue(reduceMotion ? 1 : 0);
  const translateY = useSharedValue(reduceMotion ? 0 : 10);

  useEffect(() => {
    if (reduceMotion || hasAnimated.current) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    hasAnimated.current = true;
    const delayMs = Math.min(index, 6) * 35;
    opacity.value = withDelay(
      delayMs,
      withTiming(1, { duration: MOTION_DURATION.fast, easing: Easing.out(Easing.cubic) })
    );
    translateY.value = withDelay(delayMs, withSpring(0, MOTION_SPRING.gentle));
  }, [index, reduceMotion, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={animStyle}>{children}</Animated.View>;
}
