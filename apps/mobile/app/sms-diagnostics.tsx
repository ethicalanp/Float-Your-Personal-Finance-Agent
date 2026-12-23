import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { hasSmsPermission, isSmsTrackingSupported } from "@/modules/float-sms/src";
import { useApp } from "@/context/AppContext";
import { normalizeSenderHeader } from "@/lib/sms-allowlist";
import { getSmsSyncMeta, saveSmsSyncMeta, type SmsSyncMeta } from "@/lib/sms-sync";
import { Badge, Button, Card, Screen, ScreenHeader, SectionTitle } from "@/components/ui";

export default function SmsDiagnosticsScreen() {
  const { palette } = useApp();
  const [meta, setMeta] = useState<SmsSyncMeta | null>(null);
  const [permGranted, setPermGranted] = useState<boolean>(false);
  const [supported, setSupported] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sup = isSmsTrackingSupported();
    setSupported(sup);
    setPermGranted(sup ? await hasSmsPermission() : false);
    setMeta(await getSmsSyncMeta());
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const diag = meta?.lastDiagnostics ?? null;
  const customBanks = meta?.customBankSenders ?? [];

  const treatAsBank = async (senderLabel: string) => {
    const norm = normalizeSenderHeader(senderLabel);
    if (!norm || norm.includes("*")) return;
    const next = Array.from(new Set([...customBanks, norm]));
    const updated = await saveSmsSyncMeta({ customBankSenders: next });
    setMeta(updated);
    setStatusMsg(`Added "${norm}" as a local bank sender. Re-run Scan Inbox to include it.`);
  };

  const removeCustomBank = async (header: string) => {
    const next = customBanks.filter((h) => h !== header);
    const updated = await saveSmsSyncMeta({ customBankSenders: next });
    setMeta(updated);
    setStatusMsg(`Removed "${header}" from local bank senders.`);
  };

  const ignoredEntries = Object.entries(diag?.ignoredSenders ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <Screen>
      <ScreenHeader
        title="SMS Diagnostics"
        subtitle="Counts-only pipeline health (message bodies are never shown or stored)"
      />

      <Card style={styles.card}>
        <SectionTitle>Permission & Module</SectionTitle>
        <View style={styles.row}>
          <Text style={[styles.label, { color: palette.mute }]}>Native SMS module</Text>
          <Badge label={supported ? "Registered" : "Unavailable"} tone={supported ? "ok" : "warn"} />
        </View>
        <View style={styles.row}>
          <Text style={[styles.label, { color: palette.mute }]}>READ_SMS + RECEIVE_SMS</Text>
          <Badge label={permGranted ? "Granted" : "Not granted"} tone={permGranted ? "ok" : "bad"} />
        </View>
        <View style={styles.row}>
          <Text style={[styles.label, { color: palette.mute }]}>Last error code</Text>
          <Text style={[styles.value, { color: diag?.lastErrorCode ? palette.bad : palette.ink }]}>
            {diag?.lastErrorCode ?? "None"}
          </Text>
        </View>
        <View style={{ marginTop: 8 }}>
          <Button label="Refresh" variant="secondary" onPress={() => void load()} testID="sms-diag-refresh-btn" />
        </View>
      </Card>

      <Card style={styles.card}>
        <SectionTitle>Last Scan Funnel (Counts Only)</SectionTitle>
        {!diag ? (
          <Text style={[styles.label, { color: palette.mute }]}>
            No scan recorded yet. Run Scan Inbox first.
          </Text>
        ) : (
          <View style={{ gap: 6 }}>
            <Row label="Rows returned by content://sms/inbox" value={diag.totalInboxRows} color={palette.ink} muted={palette.mute} />
            <Row label="Dropped: outside date window" value={diag.droppedOutsideWindow} color={palette.mute} muted={palette.mute} />
            <Row label="Dropped: sender not allowlisted" value={diag.droppedNotAllowlisted} color={palette.warn} muted={palette.mute} />
            <Row label="Dropped: excluded sender" value={diag.droppedExcluded} color={palette.mute} muted={palette.mute} />
            <Row label="Dropped: OTP / PIN / CVV" value={diag.droppedOtpOrSecret} color={palette.mute} muted={palette.mute} />
            <Row label="Dropped: non-financial text" value={diag.droppedNotFinancial} color={palette.mute} muted={palette.mute} />
            <Row label="Kept for JS parser" value={diag.keptForParser} color={palette.ink} muted={palette.mute} />
            <Row label="Parsed transactions" value={diag.parsedCount} color={palette.ok} muted={palette.mute} />
            <Row label="Dropped: parse failed" value={diag.parseFailedCount} color={palette.warn} muted={palette.mute} />
            <Row label="Dropped: duplicate" value={diag.duplicateCount} color={palette.mute} muted={palette.mute} />
          </View>
        )}
      </Card>

      <Card style={styles.card}>
        <SectionTitle>Ignored Senders (Header Only)</SectionTitle>
        {statusMsg && <Text style={{ color: palette.ok, fontSize: 12, marginBottom: 8 }}>{statusMsg}</Text>}
        {ignoredEntries.length === 0 ? (
          <Text style={[styles.label, { color: palette.mute }]}>No ignored senders in the last scan.</Text>
        ) : (
          <View style={{ gap: 8 }}>
            {ignoredEntries.map(([label, count]) => {
              const isMaskedPhone = label.includes("*");
              const norm = normalizeSenderHeader(label);
              const alreadyAdded = !isMaskedPhone && customBanks.includes(norm);
              return (
                <View key={label} style={styles.senderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.value, { color: palette.ink }]}>
                      {label}: {count} ignored
                    </Text>
                  </View>
                  {!isMaskedPhone && (
                    <Button
                      label={alreadyAdded ? "Added" : "Treat as bank"}
                      variant="secondary"
                      disabled={alreadyAdded}
                      onPress={() => void treatAsBank(label)}
                    />
                  )}
                </View>
              );
            })}
          </View>
        )}
      </Card>

      {customBanks.length > 0 && (
        <Card style={styles.card}>
          <SectionTitle>Local Custom Bank Senders</SectionTitle>
          <View style={{ gap: 8 }}>
            {customBanks.map((h) => (
              <View key={h} style={styles.senderRow}>
                <Text style={[styles.value, { color: palette.ink }]}>{h}</Text>
                <Button label="Remove" variant="secondary" onPress={() => void removeCustomBank(h)} />
              </View>
            ))}
          </View>
        </Card>
      )}
    </Screen>
  );
}

function Row({ label, value, color, muted }: { label: string; value: number; color: string; muted: string }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: muted }]}>{label}</Text>
      <Text style={[styles.value, { color }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 14 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 3 },
  senderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  label: { fontSize: 13, flexShrink: 1, paddingRight: 8 },
  value: { fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
