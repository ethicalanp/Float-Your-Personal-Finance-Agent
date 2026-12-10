import React, { memo, useCallback, useEffect, useState } from "react";
import { FlatList, Linking, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { ExternalLink, FileText, Mail, PhoneCall, PlusCircle, Search, Share2, ShieldAlert, ShieldCheck } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type {
  RecoveryCaseResponse,
  RecoveryDraftResponse,
  RecoveryReminderItem,
  ScamCheckResponse,
  VerifiedContact,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import {
  Badge,
  Button,
  Card,
  Chip,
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

const VerifiedContactRow = memo(function VerifiedContactRow({
  ct,
  palette,
}: {
  ct: VerifiedContact;
  palette: ReturnType<typeof useApp>["palette"];
}) {
  return (
    <Card>
      <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "600" }}>{ct.institution_name}</Text>
      <Text style={{ color: palette.cardMute, fontSize: 12 }}>
        {ct.helpline_type} ({ct.category})
      </Text>
      <View style={styles.actionRow}>
        {ct.official_phone ? (
          <Pressable
            onPress={() => void Linking.openURL(`tel:${ct.official_phone}`)}
            accessibilityRole="button"
            style={[styles.pillBtn, { borderColor: palette.cardLine, backgroundColor: palette.cardSoft }]}
          >
            <PhoneCall size={13} color={palette.accent} />
            <Text style={{ color: palette.ink, fontSize: 12 }}>{ct.official_phone}</Text>
          </Pressable>
        ) : null}
        {ct.official_portal ? (
          <Pressable
            onPress={() => void Linking.openURL(ct.official_portal!)}
            accessibilityRole="link"
            style={[styles.pillBtn, { borderColor: palette.cardLine, backgroundColor: palette.cardSoft }]}
          >
            <ExternalLink size={13} color={palette.accent} />
            <Text style={{ color: palette.ink, fontSize: 12 }}>Portal</Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
});

const RecoveryCaseRow = memo(function RecoveryCaseRow({
  c,
  palette,
  hideAmounts,
  onPress,
}: {
  c: RecoveryCaseResponse;
  palette: ReturnType<typeof useApp>["palette"];
  hideAmounts: boolean;
  onPress: () => void;
}) {
  const done = c.progress?.completed ?? 0;
  const total = c.progress?.total ?? c.checklist?.length ?? 5;
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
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
});

export default function ProtectTabScreen() {
  const { palette, hideAmounts, language, t } = useApp();
  const params = useLocalSearchParams<{ sharedText?: string }>();
  const [activeTab, setActiveTab] = useState<"check" | "recovery" | "contacts">("check");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cases, setCases] = useState<RecoveryCaseResponse[]>([]);
  const [reminders, setReminders] = useState<RecoveryReminderItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  // Scam / UPI / Link Check state
  const [checkText, setCheckText] = useState(typeof params.sharedText === "string" ? params.sharedText : "");
  const [checkingScam, setCheckingScam] = useState(false);
  const [scamResult, setScamResult] = useState<ScamCheckResponse | null>(null);
  const [scamError, setScamError] = useState<string | null>(null);

  // Verified Contacts state
  const [contacts, setContacts] = useState<VerifiedContact[]>([]);
  const [contactQuery, setContactQuery] = useState("");
  const [searchingContacts, setSearchingContacts] = useState(false);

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
      const [caseList, remList, contactList] = await Promise.all([
        api.protect.getRecoveryCases(),
        api.protect.listRecoveryReminders().catch(() => [] as RecoveryReminderItem[]),
        api.protect.getVerifiedContacts().catch(() => [] as VerifiedContact[]),
      ]);
      setCases(Array.isArray(caseList) ? caseList : []);
      setReminders(Array.isArray(remList) ? remList : []);
      setContacts(Array.isArray(contactList) ? contactList : []);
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
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setGeneratingDraft(false);
    }
  };

  const handleCheckScam = async () => {
    const clean = checkText.trim();
    if (!clean || checkingScam) return;
    setCheckingScam(true);
    setScamError(null);
    try {
      const res = await getMobileApiClient().protect.checkScam(clean, language);
      setScamResult(res);
      const isRisk = res.analysis.risk_tier === "HIGH" || res.analysis.risk_tier === "CRITICAL";
      void Haptics.notificationAsync(
        isRisk ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success
      ).catch(() => undefined);
    } catch (err) {
      setScamError(mapApiError(err).message);
    } finally {
      setCheckingScam(false);
    }
  };

  const handleSearchContacts = async (q: string) => {
    setContactQuery(q);
    setSearchingContacts(true);
    try {
      const api = getMobileApiClient();
      const out = q.trim()
        ? await api.protect.searchVerifiedContacts(q.trim())
        : await api.protect.getVerifiedContacts();
      setContacts(Array.isArray(out) ? out : []);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSearchingContacts(false);
    }
  };

  useEffect(() => {
    const sub = Linking.addEventListener("url", ({ url }) => {
      try {
        const parsed = new URL(url.replace("float://", "https://float.local/"));
        const shared = parsed.searchParams.get("sharedText") || parsed.searchParams.get("text");
        if (shared) {
          setCheckText(shared);
          setActiveTab("check");
        }
      } catch {
        // Ignore malformed deep links
      }
    });
    return () => sub.remove();
  }, []);

  const unreadReminders = reminders.filter((r) => !r.is_read).length;

  return (
    <Screen refreshing={refreshing} onRefresh={() => loadProtect(true)} keyboardAvoiding>
      <ScreenHeader
        title={t.protect.title}
        subtitle={t.protect.subtitle}
        unreadCount={unreadReminders}
        onPressBell={() => setNotifOpen(true)}
      />

      <View style={styles.actionRow}>
        <Chip label="Scam & UPI Check" active={activeTab === "check"} onPress={() => setActiveTab("check")} />
        <Chip label="1930 & Recovery" active={activeTab === "recovery"} onPress={() => setActiveTab("recovery")} />
        <Chip label="Verified Contacts" active={activeTab === "contacts"} onPress={() => setActiveTab("contacts")} />
      </View>

      {activeTab === "check" && (
        <Card testID="scam-check-card">
          <SectionTitle>{t.protect.checkTitle}</SectionTitle>
          <Text style={[styles.caption, { color: palette.cardMute }]}>
            Paste suspicious SMS/WhatsApp text, UPI ID, or use Android &quot;Share to Float&quot;. Free &amp; deterministic.
          </Text>
          <TextInput
            value={checkText}
            onChangeText={setCheckText}
            multiline
            placeholder="Paste SMS, WhatsApp forward, UPI ID, or link..."
            placeholderTextColor={palette.cardMute}
            accessibilityLabel="Suspicious message or link input"
            testID="scam-check-input"
            style={[styles.input, { borderColor: palette.cardLine, color: palette.ink, minHeight: 88, textAlignVertical: "top" }]}
          />
          <View style={styles.actionRow}>
            <Button
              label={checkingScam ? "Checking..." : t.protect.checkScam}
              onPress={() => void handleCheckScam()}
              disabled={checkingScam || !checkText.trim()}
              testID="scam-check-btn"
            />
            {checkText.length > 0 && (
              <Button label="Clear" variant="ghost" onPress={() => { setCheckText(""); setScamResult(null); }} />
            )}
          </View>
          {scamError && (
            <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 12 }}>
              {scamError}
            </Text>
          )}
          {scamResult && (
            <View style={styles.stack} testID="scam-check-result">
              <View style={styles.rowBetween}>
                <Badge
                  label={`${scamResult.analysis.risk_tier} (${scamResult.analysis.risk_score}/100)`}
                  tone={
                    scamResult.analysis.risk_tier === "CRITICAL" || scamResult.analysis.risk_tier === "HIGH"
                      ? "bad"
                      : scamResult.analysis.risk_tier === "MEDIUM"
                        ? "warn"
                        : "ok"
                  }
                />
                <ShieldCheck size={16} color={palette.accent} />
              </View>
              {scamResult.analysis.summary && (
                <Text style={{ color: palette.ink, fontSize: 13 }}>{scamResult.analysis.summary}</Text>
              )}
              {(scamResult.analysis.reasons ?? []).map((r, i) => (
                <Text key={i} style={{ color: palette.cardMute, fontSize: 12 }}>
                  • {r}
                </Text>
              ))}
              {(scamResult.analysis.recommendations ?? []).map((rec, i) => (
                <Text key={i} style={{ color: palette.ink, fontSize: 12 }}>
                  → {rec}
                </Text>
              ))}
              {(scamResult.analysis.risk_tier === "HIGH" || scamResult.analysis.risk_tier === "CRITICAL") && (
                <Button
                  label="Open 1930 Recovery Case"
                  onPress={() => {
                    setSummaryText(checkText.slice(0, 240));
                    setActiveTab("recovery");
                    setCreateOpen(true);
                  }}
                />
              )}
            </View>
          )}
        </Card>
      )}

      {activeTab === "contacts" && (
        <Card testID="verified-contacts-card">
          <SectionTitle>Verified Official Contacts</SectionTitle>
          <View style={styles.rowBetween}>
            <Search size={16} color={palette.cardMute} />
            <TextInput
              value={contactQuery}
              onChangeText={(q) => void handleSearchContacts(q)}
              placeholder="Search bank, RBI, or 1930..."
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Search verified contacts"
              testID="contacts-search-input"
              style={[styles.input, { flex: 1, borderColor: palette.cardLine, color: palette.ink }]}
            />
          </View>
          {searchingContacts ? (
            <Skeleton height={64} />
          ) : contacts.length === 0 ? (
            <EmptyState
              title="No matching verified contacts"
              body="For urgent fraud, dial 1930 or visit https://cybercrime.gov.in."
              mascotState="idle"
            />
          ) : (
            <FlatList
              data={contacts}
              scrollEnabled={false}
              keyExtractor={(ct) => ct.id}
              initialNumToRender={10}
              maxToRenderPerBatch={10}
              windowSize={5}
              renderItem={({ item: ct }) => <VerifiedContactRow ct={ct} palette={palette} />}
            />
          )}
        </Card>
      )}

      <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[styles.title, { color: palette.ink }]}>{t.protect.helpline1930}</Text>
            <Text style={[styles.caption, { color: palette.cardMute }]}>
              {t.protect.disclaimer}
            </Text>
          </View>
          <Button
            label={t.protect.call1930}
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
          <FlatList
            data={cases}
            scrollEnabled={false}
            keyExtractor={(c) => c.id}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            windowSize={5}
            renderItem={({ item: c }) => (
              <RecoveryCaseRow c={c} palette={palette} hideAmounts={hideAmounts} onPress={() => openDetail(c)} />
            )}
          />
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
    paddingHorizontal: 12,
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
  },
  chip: {
    paddingHorizontal: 12,
    minHeight: FLOAT_SPACING.minTouchTarget,
    justifyContent: "center",
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    padding: 10,
    minHeight: FLOAT_SPACING.minTouchTarget,
    fontSize: 13,
  },
  checkRow: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    padding: 10,
  },
});
