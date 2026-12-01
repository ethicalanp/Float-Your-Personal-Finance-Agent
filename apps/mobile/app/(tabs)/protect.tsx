import React, { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { ExternalLink, FileText, Mail, PhoneCall, PlusCircle, Share2, ShieldAlert } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type {
  RecoveryCaseResponse,
  RecoveryDraftResponse,
  RecoveryReminderItem,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ListRow,
  Screen,
  ScreenHeader,
  SectionTitle,
  Sheet,
  Skeleton,
} from "@/components/ui";

const INCIDENT_TYPES = [
  { key: "upi_fraud", label: "UPI Fraud" },
  { key: "phishing", label: "Phishing" },
  { key: "card_fraud", label: "Card Fraud" },
  { key: "loan_app", label: "Loan App" },
  { key: "other", label: "Other" },
] as const;

export default function ProtectTabScreen() {
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cases, setCases] = useState<RecoveryCaseResponse[]>([]);
  const [reminders, setReminders] = useState<RecoveryReminderItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  // Create incident sheet
  const [createOpen, setCreateOpen] = useState(false);
  const [scamType, setScamType] = useState("upi_fraud");
  const [amountText, setAmountText] = useState("");
  const [channelText, setChannelText] = useState("UPI");
  const [bankText, setBankText] = useState("");
  const [utrText, setUtrText] = useState("");
  const [benefText, setBenefText] = useState("");
  const [summaryText, setSummaryText] = useState("");
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail & draft sheet
  const [selectedCase, setSelectedCase] = useState<RecoveryCaseResponse | null>(null);
  const [ackNcrp, setAckNcrp] = useState("");
  const [ackBank, setAckBank] = useState("");
  const [ackFir, setAckFir] = useState("");
  const [updating, setUpdating] = useState(false);
  const [draftLang, setDraftLang] = useState<"en" | "ml" | "manglish">("en");
  const [activeDraft, setActiveDraft] = useState<RecoveryDraftResponse | null>(null);
  const [generatingDraft, setGeneratingDraft] = useState(false);

  const loadProtect = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [caseList, remList] = await Promise.all([
        api.protect.getRecoveryCases(),
        api.protect.listRecoveryReminders().catch(() => [] as RecoveryReminderItem[]),
      ]);
      setCases(Array.isArray(caseList) ? caseList : []);
      setReminders(Array.isArray(remList) ? remList : []);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadProtect(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadProtect]);

  const openDetail = (c: RecoveryCaseResponse) => {
    setSelectedCase(c);
    setAckNcrp(c.ncrp_ack_number || "");
    setAckBank(c.bank_complaint_ref || "");
    setAckFir(c.fir_number || "");
    setActiveDraft(null);
  };

  const handleCreate = async () => {
    if (submitting) return;
    if (!summaryText.trim()) {
      setFormError("Please enter a brief incident summary.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const created = await getMobileApiClient().protect.createRecoveryCase({
        scam_type: scamType,
        amount_lost: amountText ? Number(amountText) : 0,
        channel: channelText.trim() || "UPI",
        bank_name: bankText.trim() || undefined,
        transaction_reference: utrText.trim() || undefined,
        beneficiary_vpa_or_account: benefText.trim() || undefined,
        reminders_enabled: remindersEnabled,
        incident_summary: summaryText.trim(),
      });
      setCases((prev) => [created, ...prev]);
      setCreateOpen(false);
      setAmountText("");
      setBankText("");
      setUtrText("");
      setBenefText("");
      setSummaryText("");
      openDetail(created);
    } catch (err) {
      setFormError(mapApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStep = async (c: RecoveryCaseResponse, stepId: string, done: boolean) => {
    if (updating) return;
    setUpdating(true);
    try {
      const updated = await getMobileApiClient().protect.updateRecoveryCase(
        c.id,
        done ? { uncomplete_step: stepId } : { completed_step: stepId }
      );
      setCases((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedCase(updated);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setUpdating(false);
    }
  };

  const handleSaveRefs = async (c: RecoveryCaseResponse, nextRem?: boolean) => {
    if (updating) return;
    setUpdating(true);
    try {
      const updated = await getMobileApiClient().protect.updateRecoveryCase(c.id, {
        ncrp_ack_number: ackNcrp,
        bank_complaint_ref: ackBank,
        fir_number: ackFir,
        reminders_enabled: nextRem,
      });
      setCases((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedCase(updated);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setUpdating(false);
    }
  };

  const handleGenerateDraft = async (
    c: RecoveryCaseResponse,
    kind: "bank_email" | "portal_sheet" | "police_letter" | "beneficiary_freeze"
  ) => {
    if (generatingDraft) return;
    setGeneratingDraft(true);
    try {
      const draft = await getMobileApiClient().protect.generateRecoveryDraft(c.id, {
        draft_kind: kind,
        language: draftLang,
      });
      setActiveDraft(draft);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setGeneratingDraft(false);
    }
  };

  const unreadReminders = reminders.filter((r) => !r.is_read).length;

  return (
    <Screen refreshing={refreshing} onRefresh={() => loadProtect(true)}>
      <ScreenHeader
        title="Protect & 1930"
        subtitle="Recovery report pack & official channels (free)"
        unreadCount={unreadReminders}
        onPressBell={() => setNotifOpen(true)}
      />

      <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[styles.title, { color: palette.ink }]}>Emergency Helpline: 1930</Text>
            <Text style={[styles.caption, { color: palette.cardMute }]}>
              Float prepares drafts &amp; checklists only — you submit via 1930, cybercrime.gov.in, or your email app.
            </Text>
          </View>
          <Button
            label="Call 1930"
            onPress={() => void Linking.openURL("tel:1930")}
            accessibilityLabel="Call 1930 helpline"
          />
        </View>
        <View style={styles.actionRow}>
          <Pressable
            onPress={() => void Linking.openURL("https://cybercrime.gov.in")}
            accessibilityRole="link"
            style={[styles.pillBtn, { borderColor: palette.cardLine, backgroundColor: palette.card }]}
          >
            <ExternalLink size={14} color={palette.accent} />
            <Text style={{ color: palette.ink, fontSize: 12, fontFamily: FLOAT_TYPOGRAPHY.headingFamily }}>
              Open cybercrime.gov.in
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setCreateOpen(true)}
            accessibilityRole="button"
            testID="report-incident-btn"
            style={[styles.pillBtn, { borderColor: palette.accent, backgroundColor: palette.accent }]}
          >
            <PlusCircle size={14} color="#FFFFFF" />
            <Text style={{ color: "#FFFFFF", fontSize: 12, fontFamily: FLOAT_TYPOGRAPHY.headingFamily }}>
              Report Incident
            </Text>
          </Pressable>
        </View>
      </Card>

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
          <Button label="Retry" onPress={() => void loadProtect(true)} />
        </Card>
      )}

      {!loading && !errorMsg && cases.length === 0 && (
        <Card testID="protect-empty">
          <View style={styles.caseHeader}>
            <Badge label="All clear" tone="ok" />
          </View>
          <EmptyState
            title="No active recovery cases"
            body="Suspect fraud? Tap Report Incident to build your checklist and official drafts."
            mascotState="alert"
          />
        </Card>
      )}

      {!loading && cases.length > 0 && (
        <View style={styles.stack}>
          <SectionTitle>{`Recovery Incidents (${cases.length})`}</SectionTitle>
          {cases.map((c) => {
            const done = c.progress?.completed ?? 0;
            const total = c.progress?.total ?? c.checklist?.length ?? 5;
            return (
              <Pressable key={c.id} onPress={() => openDetail(c)} accessibilityRole="button">
                <Card>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.title, { color: palette.ink, textTransform: "capitalize" }]}>
                      {c.scam_type.replace(/_/g, " ")}
                    </Text>
                    <Badge label={`${c.status.replace(/_/g, " ")} (${done}/${total})`} tone="warn" />
                  </View>
                  <Text style={{ color: palette.accent, fontSize: 13, fontFamily: FLOAT_TYPOGRAPHY.headingFamily }}>
                    {c.next_step ? `Next: ${c.next_step.title}` : "All recovery steps completed"}
                  </Text>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.caption, { color: palette.cardMute }]}>
                      {formatINR(c.amount_lost ?? 0, { hideAmount: hideAmounts })}
                    </Text>
                    <Text style={[styles.caption, { color: palette.cardMute }]}>
                      {c.bank_name || c.channel || "UPI"}
                    </Text>
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={styles.stack}>
        <SectionTitle>Official Channels &amp; Evidence</SectionTitle>
        <ListRow
          title="National Cybercrime Helpline: 1930"
          description="Available 24x7 for immediate financial fraud freeze across India."
          icon={<PhoneCall size={20} color={palette.accent} strokeWidth={2} />}
          onPress={() => void Linking.openURL("tel:1930")}
        />
        <ListRow
          title="Evidence Checklist (Keep Safe)"
          description="Screenshots, bank/UPI SMS, UTR, and call logs — stored on your device only."
          icon={<ShieldAlert size={20} color={palette.ocean} strokeWidth={2} />}
        />
      </View>

      {/* Create Incident Sheet */}
      <Sheet visible={createOpen} title="Report Fraud Incident" onClose={() => setCreateOpen(false)}>
        <View style={styles.actionRow}>
          {INCIDENT_TYPES.map((t) => (
            <Pressable
              key={t.key}
              onPress={() => setScamType(t.key)}
              style={[
                styles.chip,
                {
                  borderColor: scamType === t.key ? palette.accent : palette.cardLine,
                  backgroundColor: scamType === t.key ? palette.cardSoft : palette.card,
                },
              ]}
            >
              <Text style={{ color: palette.ink, fontSize: 12 }}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="numeric"
          placeholder="Amount lost (INR)"
          placeholderTextColor={palette.cardMute}
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={channelText}
          onChangeText={setChannelText}
          placeholder="Channel (UPI / Card / NetBanking)"
          placeholderTextColor={palette.cardMute}
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={bankText}
          onChangeText={setBankText}
          placeholder="Bank name (e.g. SBI, HDFC, Federal)"
          placeholderTextColor={palette.cardMute}
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={utrText}
          onChangeText={setUtrText}
          placeholder="Transaction ID / UTR"
          placeholderTextColor={palette.cardMute}
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={benefText}
          onChangeText={setBenefText}
          placeholder="Beneficiary VPA or account"
          placeholderTextColor={palette.cardMute}
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={summaryText}
          onChangeText={setSummaryText}
          multiline
          placeholder="Brief incident summary"
          placeholderTextColor={palette.cardMute}
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink, minHeight: 68 }]}
        />
        <View style={styles.rowBetween}>
          <Text style={{ color: palette.ink, fontSize: 12 }}>Follow-up reminders (24h, 3d, 7d)</Text>
          <Switch value={remindersEnabled} onValueChange={setRemindersEnabled} />
        </View>
        {formError && <Text style={{ color: palette.bad, fontSize: 12 }}>{formError}</Text>}
        <Button label={submitting ? "Saving..." : "Save Incident"} onPress={() => void handleCreate()} loading={submitting} />
      </Sheet>

      {/* Incident Detail & Report Pack Sheet */}
      <Sheet
        visible={selectedCase !== null}
        title="Recovery Report Pack"
        onClose={() => setSelectedCase(null)}
      >
        {selectedCase && (
          <View style={styles.stack}>
            <Text style={[styles.title, { color: palette.ink, textTransform: "capitalize" }]}>
              {selectedCase.scam_type.replace(/_/g, " ")} •{" "}
              {formatINR(selectedCase.amount_lost ?? 0, { hideAmount: hideAmounts })}
            </Text>
            <Text style={{ color: palette.accent, fontSize: 12 }}>
              {selectedCase.next_step ? `Next: ${selectedCase.next_step.title}` : "All steps completed"}
            </Text>

            <SectionTitle>Checklist</SectionTitle>
            {(selectedCase.checklist ?? []).map((step) => {
              const done = step.status === "completed";
              return (
                <Pressable
                  key={step.step}
                  onPress={() => void handleToggleStep(selectedCase, step.step, done)}
                  style={[styles.checkRow, { borderColor: palette.cardLine, backgroundColor: palette.cardSoft }]}
                >
                  <Text style={{ color: done ? palette.ok : palette.ink, fontSize: 13 }}>
                    {done ? "✓" : "○"} {step.title}
                  </Text>
                </Pressable>
              );
            })}

            <TextInput
              value={ackNcrp}
              onChangeText={setAckNcrp}
              placeholder="NCRP Acknowledgment No."
              placeholderTextColor={palette.cardMute}
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
            />
            <TextInput
              value={ackBank}
              onChangeText={setAckBank}
              placeholder="Bank Complaint Ref"
              placeholderTextColor={palette.cardMute}
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
            />
            <TextInput
              value={ackFir}
              onChangeText={setAckFir}
              placeholder="FIR Number (if filed)"
              placeholderTextColor={palette.cardMute}
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
            />
            <Button label="Save References" onPress={() => void handleSaveRefs(selectedCase)} loading={updating} />

            <SectionTitle>Drafts (You Send Yourself)</SectionTitle>
            <View style={styles.actionRow}>
              {(["en", "ml", "manglish"] as const).map((lng) => (
                <Pressable
                  key={lng}
                  onPress={() => setDraftLang(lng)}
                  style={[
                    styles.chip,
                    {
                      borderColor: draftLang === lng ? palette.accent : palette.cardLine,
                      backgroundColor: draftLang === lng ? palette.cardSoft : palette.card,
                    },
                  ]}
                >
                  <Text style={{ color: palette.ink, fontSize: 11 }}>
                    {lng === "en" ? "EN" : `${lng} (needsReview)`}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.actionRow}>
              {(
                [
                  ["bank_email", "Bank Email"],
                  ["portal_sheet", "Portal Sheet"],
                  ["police_letter", "Police Letter"],
                  ["beneficiary_freeze", "Freeze Req"],
                ] as const
              ).map(([kind, lbl]) => (
                <Pressable
                  key={kind}
                  onPress={() => void handleGenerateDraft(selectedCase, kind)}
                  disabled={generatingDraft}
                  style={[styles.pillBtn, { borderColor: palette.cardLine, backgroundColor: palette.cardSoft }]}
                >
                  <FileText size={13} color={palette.ink} />
                  <Text style={{ color: palette.ink, fontSize: 11 }}>{lbl}</Text>
                </Pressable>
              ))}
            </View>

            {activeDraft && (
              <Card>
                <Text style={[styles.title, { color: palette.ink, fontSize: 13 }]}>{activeDraft.subject}</Text>
                {activeDraft.needs_review && <Badge label="needsReview" tone="warn" />}
                <Text style={{ color: palette.cardMute, fontSize: 11 }}>{activeDraft.body}</Text>
                <View style={styles.actionRow}>
                  <Pressable
                    onPress={() => void Share.share({ title: activeDraft.subject, message: activeDraft.body })}
                    style={[styles.pillBtn, { borderColor: palette.cardLine, backgroundColor: palette.cardSoft }]}
                  >
                    <Share2 size={13} color={palette.ink} />
                    <Text style={{ color: palette.ink, fontSize: 12 }}>Share / Copy</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void Linking.openURL(activeDraft.mailto_url)}
                    style={[styles.pillBtn, { borderColor: palette.accent, backgroundColor: palette.accent }]}
                  >
                    <Mail size={13} color="#FFFFFF" />
                    <Text style={{ color: "#FFFFFF", fontSize: 12 }}>Email App</Text>
                  </Pressable>
                </View>
              </Card>
            )}
          </View>
        )}
      </Sheet>

      {/* Reminders Sheet */}
      <Sheet visible={notifOpen} title="Follow-Up Reminders" onClose={() => setNotifOpen(false)}>
        {reminders.length === 0 ? (
          <Text style={{ color: palette.cardMute, fontSize: 13, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily }}>
            No recovery follow-up reminders right now.
          </Text>
        ) : (
          reminders.map((r) => (
            <Card key={r.id}>
              <Text style={[styles.title, { color: palette.ink, fontSize: 13 }]}>{r.title}</Text>
              <Text style={[styles.caption, { color: palette.cardMute }]}>{r.body}</Text>
            </Card>
          ))
        )}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: FLOAT_SPACING.sm },
  caseHeader: { flexDirection: "row" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  title: { fontSize: 14, fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  caption: { fontSize: 12, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  pillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    padding: 10,
    fontSize: 13,
  },
  checkRow: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    padding: 10,
  },
});
