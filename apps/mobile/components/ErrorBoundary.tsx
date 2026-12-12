import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    // Intentionally omit raw state/PII from logs; log only error name/message
    console.error("[ErrorBoundary]", error?.name, error?.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.body}>Float hit an unexpected display issue. Your data is safe.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry screen"
            onPress={() => this.setState({ hasError: false })}
            style={styles.btn}
          >
            <Text style={styles.btnText}>Try again</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "#f7f7f5" },
  title: { fontSize: 20, fontWeight: "700", color: "#111211", marginBottom: 8 },
  body: { fontSize: 14, color: "#5c5f5b", textAlign: "center", marginBottom: 20 },
  btn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: 24,
    justifyContent: "center",
    borderRadius: FLOAT_RADII.md,
    backgroundColor: "#e4572e",
  },
  btnText: { color: "#ffffff", fontWeight: "600", fontSize: 15 },
});
