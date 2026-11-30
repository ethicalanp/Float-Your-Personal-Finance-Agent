import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FileSearch, Link2, PhoneCall, ShieldAlert } from "lucide-react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Badge, Card, EmptyState, ListRow, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

const PROTECT_MODULES = [
  {
    key: "scam-check",
    title: "Message & UPI Scam Check",
    description: "Inspect suspicious SMS, WhatsApp forwards, or payment requests.",
    Icon: FileSearch,
  },
  {
    key: "link-check",
    title: "Phishing Link Inspector",
    description: "Verify shortened URLs and lookalike banking domains.",
    Icon: Link2,
  },
  {
    key: "triage",
    title: "First-Hour Recovery Checklist",
    description: "Step-by-step bank freeze and cybercrime reporting workflow.",
    Icon: ShieldAlert,
  },
];

export default function ProtectTabScreen() {
  const { palette } = useApp();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [casesCount, setCasesCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await getMobileApiClient().protect.getRecoveryCases();
        setCasesCount(Array.isArray(res) ? res.length : 0);
      } catch (err) {
        setErrorMsg(mapApiError(err).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <Screen>
      <ScreenHeader
        title="Protect & 1930"
        subtitle="Fraud triage & official cybercrime channels"
        onPressBell={() => setNotifOpen(true)}
      />

      {loading && (
        <View style={styles.stack} testID="protect-skeleton">
          <Skeleton height={110} />
          <Skeleton height={68} />
        </View>
      )}

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily }}>
            {errorMsg}
          </Text>
        </Card>
      )}

      {!loading && !errorMsg && (
        <Card testID="protect-empty">
          <View style={styles.caseHeader}>
            <Badge label={casesCount === 0 ? "All clear" : `${casesCount} active`} tone={casesCount === 0 ? "ok" : "warn"} />
          </View>
          <EmptyState
            title={casesCount === 0 ? "No active recovery cases" : `${casesCount} recovery case(s)`}
            body="Suspect fraud? Call National Cybercrime Helpline 1930 immediately or report at cybercrime.gov.in."
            mascotState="alert"
          />
        </Card>
      )}

      <View style={styles.stack}>
        <SectionTitle>Protection tools</SectionTitle>
        <ListRow
          title="National Cybercrime Helpline: 1930"
          description="Available 24x7 for financial fraud reporting across India."
          icon={<PhoneCall size={20} color={palette.accent} strokeWidth={2} />}
        />
        {PROTECT_MODULES.map(({ key, title, description, Icon }) => (
          <ListRow
            key={key}
            title={title}
            description={description}
            icon={<Icon size={20} color={palette.ocean} strokeWidth={2} />}
            badgeLabel="Soon"
          />
        ))}
      </View>

      <Sheet visible={notifOpen} title="Notifications" onClose={() => setNotifOpen(false)}>
        <Text style={{ color: palette.cardMute, fontSize: 13, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily }}>
          No unread security alerts right now.
        </Text>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: FLOAT_SPACING.sm },
  caseHeader: { flexDirection: "row" },
});
