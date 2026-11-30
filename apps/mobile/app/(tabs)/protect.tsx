import React, { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { RecoveryCaseResponse, ScamCheckResponse, VerifiedContact } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { analyzeUpiOrLinkOffline, type OfflineUpiCheckResult } from "@/lib/protect-offline";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SectionTitle, Skeleton } from "@/components/ui";

export default function ProtectScreen() {
  const router = useRouter();
  const { palette, language } = useApp();
  const [messageText, setMessageText] = useState("");
  const [checking, setChecking] = useState(false);
  const [scamResult, setScamResult] = useState<ScamCheckResponse | null>(null);

  const [upiInput, setUpiInput] = useState("");
  const [upiResult, setUpiResult] = useState<OfflineUpiCheckResult | null>(null);

  const [contacts, setContacts] = useState<VerifiedContact[]>([]);
  const [cases, setCases] = useState<RecoveryCaseResponse[]>([]);
  const [loadingLists, setLoadingLists] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [bankName, setBankName] = useState("SBI");
  const [txnAmount, setTxnAmount] = useState("5000");
  const [txnRef, setTxnRef] = useState("UTR123456");
  const [draftText, setDraftText] = useState<string | null>(null);

  const loadProtectData = useCallback(async () => {
    setLoadingLists(true);
    try {
      const api = getMobileApiClient();
      const [cList, rList] = await Promise.all([
        api.protect.getVerifiedContacts().catch(() => []),
        api.protect.getRecoveryCases().catch(() => []),
      ]);
      setContacts(Array.isArray(cList) ? cList : []);
      setCases(Array.isArray(rList) ? rList : []);
    } finally {
      setLoadingLists(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadProtectData();
    }, 0);
    return () => clearTimeout(id);
  }, [loadProtectData]);

  const handleCheckMessage = async () => {
    if (checking || !messageText.trim()) return;
    setChecking(true);
    setErrorMsg(null);
    try {
      setScamResult(await getMobileApiClient().protect.checkScam(messageText.trim(), language));
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setChecking(false);
    }
  };

  const handleDraftComplaint = async () => {
    setErrorMsg(null);
    try {
      const res = await getMobileApiClient().protect.draftComplaint({
        bank_name: bankName || "Bank",
        account_number_mask: "XXXX-1234",
        transaction_reference: txnRef || "UTR-UNKNOWN",
        transaction_amount: Math.max(1, Number(txnAmount) || 1),
        description: "Unauthorized UPI/bank debit reported within golden hour.",
      });
      setDraftText(res.draft_text);
      await Share.share({ message: res.draft_text }).catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const openVerifiedContact = (c: VerifiedContact) => {
    // Only allow calling or opening URLs that come directly from the verified list
    if (c.official_phone) {
      void Linking.openURL(`tel:${c.official_phone.replace(/[^+\d]/g, "")}`).catch(() => undefined);
    } else if (c.official_portal && c.official_portal.startsWith("https://")) {
      void Linking.openURL(c.official_portal).catch(() => undefined);
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title="Protect"
        subtitle="Scam check, UPI/link audit & 1930 golden hour"
        onPressBell={() => router.push("/notifications")}
      />

      <Card style={{ borderColor: palette.warn, backgroundColor: palette.soft }}>
        <View style={styles.rowBetween}>
          <SectionTitle>Golden Hour: Call 1930</SectionTitle>
          <Badge label="Always Free" tone="ok" />
        </View>
        <Text style={[styles.body, { color: palette.ink }]}>
          The first 60 minutes are critical to freeze fraudulent transfers. Call 1930 or report at cybercrime.gov.in immediately.
        </Text>
        <View style={styles.rowGap}>
          <Button label="Call 1930" onPress={() => void Linking.openURL("tel:1930")} testID="protect-call-1930" />
          <Button label="cybercrime.gov.in" variant="secondary" onPress={() => void Linking.openURL("https://cybercrime.gov.in")} />
        </View>
      </Card>

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}

      <Card>
        <SectionTitle>Message Scam Checker</SectionTitle>
        <TextInput
          value={messageText}
          onChangeText={setMessageText}
          multiline
          placeholder="Paste suspicious SMS / WhatsApp message..."
          placeholderTextColor={palette.mute}
          style={[styles.textarea, { color: palette.ink, borderColor: palette.line }]}
          testID="protect-message-input"
        />
        <Button label={checking ? "Checking..." : "Check Message"} onPress={handleCheckMessage} loading={checking} testID="protect-check-btn" />
        {scamResult && (
          <View style={{ marginTop: 10, gap: 4 }} testID="protect-scam-result">
            <Badge
              label={`Risk: ${scamResult.analysis.risk_tier} (${scamResult.analysis.risk_score}/100)`}
              tone={
                scamResult.analysis.risk_tier === "HIGH" || scamResult.analysis.risk_tier === "CRITICAL"
                  ? "bad"
                  : scamResult.analysis.risk_tier === "MEDIUM"
                    ? "warn"
                    : "ok"
              }
            />
            {scamResult.analysis.reasons.map((r, i) => (
              <Text key={i} style={[styles.caption, { color: palette.ink }]}>• {r}</Text>
            ))}
          </View>
        )}
      </Card>

      <Card>
        <SectionTitle>UPI / Link Checker (Offline)</SectionTitle>
        <TextInput
          value={upiInput}
          onChangeText={setUpiInput}
          placeholder="Paste UPI handle or URL (works offline)"
          placeholderTextColor={palette.mute}
          style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
          testID="protect-upi-input"
        />
        <Button label="Check UPI / Link" variant="secondary" onPress={() => setUpiResult(analyzeUpiOrLinkOffline(upiInput))} testID="protect-upi-btn" />
        {upiResult && (
          <View style={{ marginTop: 8, gap: 4 }}>
            <Badge
              label={`Offline Risk: ${upiResult.riskTier.toUpperCase()} (${upiResult.score}/100)`}
              tone={upiResult.riskTier === "high" ? "bad" : upiResult.riskTier === "medium" ? "warn" : "ok"}
            />
            <Text style={[styles.caption, { color: palette.ink }]}>{upiResult.guidance}</Text>
          </View>
        )}
      </Card>

      <Card>
        <SectionTitle>1930 Complaint Summary Draft</SectionTitle>
        <View style={styles.rowGap}>
          <TextInput value={bankName} onChangeText={setBankName} placeholder="Bank" placeholderTextColor={palette.mute} style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={txnAmount} onChangeText={setTxnAmount} keyboardType="numeric" placeholder="Amount INR" placeholderTextColor={palette.mute} style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]} />
        </View>
        <TextInput value={txnRef} onChangeText={setTxnRef} placeholder="UTR / Reference ID" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
        <Button label="Generate & Share Summary Draft" variant="secondary" onPress={handleDraftComplaint} />
        {draftText && <Text style={[styles.caption, { color: palette.mute, marginTop: 8 }]}>{draftText}</Text>}
      </Card>

      <SectionTitle>Recovery Tracker</SectionTitle>
      <Button
        label="Log New Recovery Case"
        variant="secondary"
        onPress={async () => {
          await getMobileApiClient().protect.createRecoveryCase({
            scam_type: "unauthorized_upi",
            incident_summary: `Reported ${bankName} txn ${txnRef}`,
            amount_lost: Number(txnAmount) || 0,
            bank_name: bankName,
          });
          await loadProtectData();
        }}
      />
      {loadingLists ? (
        <Skeleton height={80} />
      ) : cases.length === 0 ? (
        <Card><EmptyState title="No recovery cases logged" body="Log a 1930 / bank dispute case to track follow-up steps." /></Card>
      ) : (
        cases.map((c) => (
          <Card key={c.id}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: palette.ink }]}>{c.scam_type || "Dispute Case"}</Text>
              <Badge label={c.status} tone="neutral" />
            </View>
            <Text style={[styles.caption, { color: palette.mute }]}>{c.incident_summary}</Text>
          </Card>
        ))
      )}

      <SectionTitle>Verified Official Contacts</SectionTitle>
      {contacts.map((c) => (
        <Pressable key={c.id} onPress={() => openVerifiedContact(c)} accessibilityRole="button">
          <Card>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: palette.ink }]}>{c.institution_name}</Text>
              <Badge label={c.official_phone || "Official Link"} tone="ok" />
            </View>
            <Text style={[styles.caption, { color: palette.mute }]}>{c.category} • Tap to open verified channel</Text>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowGap: { flexDirection: "row", gap: 8, marginTop: 8 },
  title: { fontSize: 15, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  body: { fontSize: 13, lineHeight: 19, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  caption: { fontSize: 12, marginTop: 3, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginTop: 8 },
  textarea: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, padding: 12, minHeight: 90, textAlignVertical: "top", fontSize: 14, marginVertical: 8 },
});
