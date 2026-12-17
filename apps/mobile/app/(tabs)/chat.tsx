import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowUpRight, CheckCircle2, History, Send, Sparkles, Square, SquarePen, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SHADOWS, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { AssistantAction, AssistantChatResponse, CitationItem, ScreenRouteKey } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getAccessToken, getApiBaseUrl, getMobileApiClient } from "@/lib/api";
import { getGreetingKey } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { hapticSelect, hapticSuccess } from "@/lib/haptics";
import { FloatMascot } from "@/components/FloatMascot";
import { Button, Card, Chip, EmptyState, IconButton, ListRow, Screen, SectionTitle, Sheet, Skeleton } from "@/components/ui";

const SCREEN_ROUTE_MAP: Record<ScreenRouteKey, string> = {
  plan: "/plan",
  protect: "/protect",
  borrow: "/borrow",
  profile: "/profile",
  goals: "/plan/goals",
  recurring: "/plan/recurring",
  budget: "/plan/budget",
};

const CAPABILITY_CHIPS = ["Budget", "Scam check", "Loan readiness", "SIP"];

export function deriveSuggestedPrompts(opts: { hasConsent: boolean | null; isOffline: boolean }): string[] {
  if (opts.hasConsent === false) {
    return [
      "How does Float protect my privacy under DPDP?",
      "What can I still use without AI consent?",
      "What should I do in the first hour of UPI fraud?",
    ];
  }
  if (opts.isOffline) {
    return [
      "What are the official 1930 cybercrime helpline steps?",
      "How does the 50/30/20 budget rule work in INR?",
      "How do I verify an RBI-registered NBFC?",
    ];
  }
  return [
    "Review my 50/30/20 monthly budget headroom",
    "Check if a UPI KYC SMS is a scam",
    "What affects my indicative borrow readiness?",
    "How much SIP do I need for a ₹5L emergency goal?",
  ];
}

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  citations?: CitationItem[];
  actions?: AssistantAction[];
  why?: string;
  traceId?: string;
  feedback?: "up" | "down";
}

export default function ChatScreen() {
  const router = useRouter();
  const { palette, t, chatDraft, setChatDraft, language, isOffline } = useApp();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [conversations, setConversations] = useState<{ id: string; title?: string }[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [hasConsent, setHasConsent] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryCountdown, setRetryCountdown] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [refreshingHistory, setRefreshingHistory] = useState(false);
  const [whyTurn, setWhyTurn] = useState<ChatTurn | null>(null);
  const [confirmedDrafts, setConfirmedDrafts] = useState<Record<string, boolean>>({});
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (retryCountdown <= 0) return;
    const id = setInterval(() => setRetryCountdown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [retryCountdown]);

  const loadConversations = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshingHistory(true);
    else setLoadingHistory(true);
    try {
      const token = await getAccessToken().catch(() => null);
      if (token) {
        const res = await fetch(`${getApiBaseUrl()}/api/v1/assistant/conversations`, {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null);
        if (res?.ok) {
          const list = await res.json().catch(() => []);
          if (Array.isArray(list)) setConversations(list);
        }
      }
    } finally {
      setLoadingHistory(false);
      setRefreshingHistory(false);
    }
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const api = getMobileApiClient();
      const me = await api.auth.getProfile().catch(() => null);
      const consentVal = (me as { consent?: { ai_data_processing_consent?: boolean }; ai_data_processing_consent?: boolean } | null)?.consent?.ai_data_processing_consent
        ?? (me as { ai_data_processing_consent?: boolean } | null)?.ai_data_processing_consent;
      setHasConsent(Boolean(consentVal));
      await loadConversations(false);
    } catch {
      setHasConsent(false);
    }
  }, [loadConversations]);

  useEffect(() => {
    const id = setTimeout(() => {
      void bootstrap();
    }, 0);
    return () => clearTimeout(id);
  }, [bootstrap]);

  async function handleConfirmDraft(turnId: string, idx: number, action: Extract<AssistantAction, { type: "draft_card" }>) {
    const key = `${turnId}-${idx}`;
    if (confirmedDrafts[key]) return;
    try {
      const api = getMobileApiClient();
      if (action.draft_kind === "goal") {
        await api.plan.createGoal(action.payload as never);
      } else if (action.draft_kind === "recurring") {
        await api.recurring.createCommitment(action.payload as never);
      } else if (action.draft_kind === "budget") {
        await api.plan.upsertBudget(action.payload as never);
      }
      setConfirmedDrafts((prev) => ({ ...prev, [key]: true }));
      hapticSuccess();
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  }

  async function handleFeedback(turn: ChatTurn, rating: "up" | "down") {
    setTurns((prev) => prev.map((item) => (item.id === turn.id ? { ...item, feedback: rating } : item)));
    hapticSelect();
    try {
      const token = await getAccessToken().catch(() => null);
      if (!token) return;
      await fetch(`${getApiBaseUrl()}/api/v1/assistant/feedback`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ trace_id: turn.traceId, rating }),
      });
    } catch {
      // Non-critical feedback failure
    }
  }

  async function handleDeleteConversation(id: string) {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (conversationId === id) {
      setConversationId(undefined);
      setTurns([]);
    }
    try {
      const token = await getAccessToken().catch(() => null);
      if (token) {
        await fetch(`${getApiBaseUrl()}/api/v1/assistant/conversations/${id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      // Ignore network errors on delete
    }
  }

  async function sendMessage(overrideText?: string) {
    const q = (overrideText ?? chatDraft).trim();
    if (!q || sending || retryCountdown > 0) return;

    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: "user", text: q };
    const assistantId = `a-${Date.now() + 1}`;
    setTurns((prev) => [...prev, userTurn]);
    if (!overrideText) setChatDraft("");
    setErrorMsg(null);
    setSending(true);
    abortRef.current = new AbortController();

    try {
      const token = await getAccessToken().catch(() => null);
      if (token && typeof ReadableStream !== "undefined") {
        const streamRes = await fetch(`${getApiBaseUrl()}/api/v1/assistant/chat/stream`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            question: q,
            language_hint: language,
            ...(conversationId ? { conversation_id: conversationId } : {}),
          }),
          signal: abortRef.current.signal,
        }).catch(() => null);

        if (streamRes?.ok && streamRes.body?.getReader) {
          const reader = streamRes.body.getReader();
          const decoder = new TextDecoder();
          let streamedText = "";
          let finalPayload: AssistantChatResponse | null = null;
          setTurns((prev) => [...prev, { id: assistantId, role: "assistant", text: "" }]);

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            for (const line of chunk.split(/\r?\n/)) {
              if (!line.startsWith("data:")) continue;
              const raw = line.slice(5).trim();
              if (!raw || raw === "[DONE]") continue;
              try {
                const evt = JSON.parse(raw) as { delta?: string; answer?: string } & Partial<AssistantChatResponse>;
                if (evt.delta) {
                  streamedText += evt.delta;
                  setTurns((prev) => prev.map((tItem) => (tItem.id === assistantId ? { ...tItem, text: streamedText } : tItem)));
                }
                if (evt.answer) {
                  finalPayload = evt as AssistantChatResponse;
                }
              } catch {
                // Ignore partial SSE JSON chunks
              }
            }
          }

          if (finalPayload) {
            setTurns((prev) =>
              prev.map((tItem) =>
                tItem.id === assistantId
                  ? {
                      ...tItem,
                      text: finalPayload!.answer || streamedText,
                      citations: finalPayload!.citations,
                      actions: finalPayload!.actions,
                      traceId: finalPayload!.trace_id,
                      why: `Status: ${finalPayload!.status}`,
                    }
                  : tItem
              )
            );
            return;
          }
          if (streamedText) return;
        }
      }

      const api = getMobileApiClient();
      const res: AssistantChatResponse = await api.assistant.chat({
        question: q,
        language_hint: language,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      } as never);
      const anyRes = res as AssistantChatResponse & { conversation_id?: string; route?: string; confidence?: string };
      if (anyRes.conversation_id) setConversationId(anyRes.conversation_id);
      setTurns((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          text: res.answer,
          citations: res.citations,
          actions: res.actions,
          traceId: res.trace_id,
          why: `Status: ${res.status}${anyRes.route ? ` · Route: ${anyRes.route}` : ""}${anyRes.confidence ? ` · Confidence: ${anyRes.confidence}` : ""}`,
        },
      ]);
      hapticSelect();
    } catch (err) {
      const mapped = mapApiError(err);
      setErrorMsg(mapped.message);
      if (mapped.retryAfterSec) setRetryCountdown(mapped.retryAfterSec);
      if (!overrideText) setChatDraft(q); // preserve draft on failure
    } finally {
      setSending(false);
      abortRef.current = null;
    }
  }

  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;
  const fontDisplay = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const sendDisabled = !chatDraft.trim() || hasConsent === false || retryCountdown > 0;
  const suggestedPrompts = deriveSuggestedPrompts({ hasConsent, isOffline });
  const greeting = t.greetings[getGreetingKey()];

  return (
    <Screen scroll={false} edges={["top"]} keyboardAvoiding>
      <View style={[styles.topBar, { borderBottomColor: palette.line }]}>
        <IconButton
          icon={<History size={20} color={palette.ink} strokeWidth={2} />}
          accessibilityLabel="Conversations"
          testID="chat-drawer-btn"
          onPress={() => setDrawerOpen(true)}
        />
        <View style={styles.titleRow}>
          <FloatMascot state={sending ? "thinking" : errorMsg ? "alert" : "idle"} size="sm" />
          <Text style={[styles.title, { color: palette.ink, fontFamily: fontSemiBold }]} numberOfLines={1}>
            {t.chat.title}
          </Text>
        </View>
        <IconButton
          icon={<SquarePen size={20} color={palette.ocean} strokeWidth={2} />}
          accessibilityLabel={t.chat.newChat}
          testID="chat-new-btn"
          onPress={() => {
            setConversationId(undefined);
            setTurns([]);
          }}
        />
      </View>

      <Text style={[styles.disclosure, { color: palette.mute, fontFamily: fontBody }]}>{t.chat.disclosure}</Text>

      {hasConsent === false && (
        <View
          accessibilityRole="alert"
          testID="consent-gate-banner"
          style={[styles.banner, { backgroundColor: palette.soft, borderColor: palette.warn }]}
        >
          <Text style={{ color: palette.ink, fontSize: 13, flex: 1, fontFamily: fontBody }}>{t.chat.consentBanner}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/consent")}
            style={styles.consentBtn}
          >
            <Text style={{ color: palette.accent, fontWeight: "700", fontFamily: fontSemiBold }}>{t.chat.grantConsent}</Text>
          </Pressable>
        </View>
      )}

      {errorMsg && (
        <View
          accessibilityRole="alert"
          testID="chat-error"
          style={[styles.banner, { backgroundColor: palette.soft, borderColor: palette.bad }]}
        >
          <Text style={{ color: palette.bad, fontSize: 13, flex: 1, fontFamily: fontBody }}>
            {retryCountdown > 0 ? `${errorMsg} (${retryCountdown}s)` : errorMsg}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => sendMessage(turns[turns.length - 1]?.text)}>
            <Text style={{ color: palette.accent, fontWeight: "700", fontFamily: fontSemiBold }}>{t.chat.retry}</Text>
          </Pressable>
        </View>
      )}

      <FlatList
        data={turns}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.emptyWrap} testID="chat-empty-state">
            <Card>
              <View style={styles.emptyHero}>
                <FloatMascot state="idle" size="lg" />
                <Text style={[styles.emptyGreeting, { color: palette.ink, fontFamily: fontDisplay }]}>
                  {greeting}, ask Float.ai
                </Text>
                <Text style={[styles.emptyBody, { color: palette.cardMute, fontFamily: fontBody }]}>
                  Calm guidance on your INR budget, fraud safety, and indicative borrowing readiness.
                </Text>
                <View style={styles.capRow}>
                  {CAPABILITY_CHIPS.map((cap) => (
                    <Chip
                      key={cap}
                      label={cap}
                      tone="ocean"
                      onPress={() => setChatDraft(`Help me with ${cap.toLowerCase()}`)}
                    />
                  ))}
                </View>
              </View>
            </Card>
            <View style={styles.promptStack}>
              <SectionTitle>{t.chat.suggestedPrompts}</SectionTitle>
              {suggestedPrompts.map((prompt) => (
                <ListRow
                  key={prompt}
                  title={prompt}
                  icon={<Sparkles size={18} color={palette.accent} strokeWidth={2} />}
                  onPress={() => {
                    if (hasConsent === false) {
                      setChatDraft(prompt);
                    } else {
                      void sendMessage(prompt);
                    }
                  }}
                />
              ))}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.bubble,
              item.role === "assistant" && FLOAT_SHADOWS.sm,
              {
                alignSelf: item.role === "user" ? "flex-end" : "flex-start",
                backgroundColor: item.role === "user" ? palette.accent : palette.card,
                borderColor: item.role === "user" ? palette.accent : palette.cardLine,
              },
            ]}
          >
            <Text
              style={{
                color: item.role === "user" ? palette.accentInk : palette.ink,
                fontSize: 14,
                lineHeight: 20,
                fontFamily: fontBody,
              }}
            >
              {item.text}
            </Text>
            {item.citations && item.citations.length > 0 && (
              <View style={styles.citeRow}>
                {item.citations.map((c, idx) => (
                  <Chip key={idx} label={c.source_title} tone="ocean" />
                ))}
              </View>
            )}
            {item.actions && item.actions.length > 0 && (
              <View style={styles.actionStack}>
                {item.actions.map((act, idx) =>
                  act.type === "open_screen" ? (
                    <Pressable
                      key={`act-${idx}`}
                      accessibilityRole="button"
                      onPress={() => router.push((SCREEN_ROUTE_MAP[act.route_key] || "/home") as never)}
                      style={[styles.actionBtn, { borderColor: palette.accent, backgroundColor: palette.cardSoft }]}
                    >
                      <Text style={{ color: palette.accent, fontSize: 12, fontFamily: fontSemiBold }}>{act.label}</Text>
                      <ArrowUpRight size={14} color={palette.accent} />
                    </Pressable>
                  ) : (
                    <Card key={`act-${idx}`}>
                      <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontSemiBold }}>{act.title}</Text>
                      <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>{act.summary}</Text>
                      <View style={{ marginTop: 6 }}>
                        {confirmedDrafts[`${item.id}-${idx}`] ? (
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                            <CheckCircle2 size={14} color={palette.ok} />
                            <Text style={{ color: palette.ok, fontSize: 12, fontFamily: fontSemiBold }}>Saved</Text>
                          </View>
                        ) : (
                          <Button
                            label="Confirm & Save"
                            onPress={() => void handleConfirmDraft(item.id, idx, act)}
                            testID={`confirm-draft-${idx}`}
                          />
                        )}
                      </View>
                    </Card>
                  )
                )}
              </View>
            )}
            {item.role === "assistant" && (
              <View style={styles.citeRow}>
                {item.why && (
                  <Pressable accessibilityRole="button" onPress={() => setWhyTurn(item)} style={styles.whyBtn}>
                    <Text style={{ color: palette.ocean, fontSize: 12, fontWeight: "600", fontFamily: fontSemiBold }}>
                      {t.chat.whyAnswer}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Helpful response"
                  onPress={() => void handleFeedback(item, "up")}
                  style={styles.feedbackBtn}
                >
                  <ThumbsUp size={14} color={item.feedback === "up" ? palette.ok : palette.cardMute} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Unhelpful response"
                  onPress={() => void handleFeedback(item, "down")}
                  style={styles.feedbackBtn}
                >
                  <ThumbsDown size={14} color={item.feedback === "down" ? palette.bad : palette.cardMute} />
                </Pressable>
              </View>
            )}
          </View>
        )}
      />

      <View style={[styles.composerBar, { backgroundColor: palette.card, borderTopColor: palette.cardLine }]}>
        <TextInput
          accessibilityLabel={t.chat.placeholder}
          testID="chat-input"
          value={chatDraft}
          onChangeText={setChatDraft}
          editable={hasConsent !== false}
          placeholder={t.chat.placeholder}
          placeholderTextColor={palette.faint}
          multiline
          style={[styles.input, { color: palette.ink, fontFamily: fontBody }]}
        />
        {sending ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.chat.stop}
            onPress={() => {
              abortRef.current?.abort();
              setSending(false);
            }}
            style={[styles.sendBtn, { backgroundColor: palette.warn }]}
          >
            <Square size={18} color={palette.accentInk} fill={palette.accentInk} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            testID="chat-send-btn"
            disabled={sendDisabled}
            onPress={() => sendMessage()}
            style={[styles.sendBtn, { backgroundColor: palette.accent, opacity: sendDisabled ? 0.5 : 1 }]}
          >
            <Send size={18} color={palette.accentInk} strokeWidth={2.2} />
          </Pressable>
        )}
      </View>

      <Sheet visible={drawerOpen} title="Conversations" onClose={() => setDrawerOpen(false)}>
        {loadingHistory ? (
          <View style={{ gap: 8 }} testID="chat-drawer-skeleton">
            <Skeleton height={52} />
            <Skeleton height={52} />
            <Skeleton height={52} />
          </View>
        ) : conversations.length === 0 ? (
          <EmptyState title="No saved conversations yet" body="Start a chat to see your history here." mascotState="idle" />
        ) : (
          <FlatList
            data={conversations}
            keyExtractor={(c) => c.id}
            style={{ maxHeight: 340 }}
            refreshControl={
              <RefreshControl refreshing={refreshingHistory} onRefresh={() => void loadConversations(true)} />
            }
            renderItem={({ item: c }) => (
              <View style={[styles.drawerRow, { backgroundColor: palette.cardSoft }]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setConversationId(c.id);
                    setDrawerOpen(false);
                  }}
                  style={styles.drawerItem}
                >
                  <Text style={{ color: palette.ink, fontWeight: "600", fontFamily: fontSemiBold }}>
                    {c.title || "Conversation"}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete conversation ${c.title || c.id}`}
                  onPress={() => void handleDeleteConversation(c.id)}
                  style={styles.feedbackBtn}
                >
                  <Trash2 size={15} color={palette.bad} />
                </Pressable>
              </View>
            )}
          />
        )}
      </Sheet>

      <Sheet visible={Boolean(whyTurn)} title={t.chat.whyAnswer} onClose={() => setWhyTurn(null)}>
        <Text style={{ color: palette.ink, fontSize: 14, fontFamily: fontBody }}>{whyTurn?.why}</Text>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: FLOAT_SPACING.md,
    paddingVertical: FLOAT_SPACING.sm,
    borderBottomWidth: 1,
    gap: FLOAT_SPACING.sm,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: FLOAT_SPACING.sm, flexShrink: 1 },
  title: { fontSize: 17, fontWeight: "700", flexShrink: 1 },
  disclosure: { fontSize: 11, textAlign: "center", paddingVertical: FLOAT_SPACING.xs, paddingHorizontal: FLOAT_SPACING.md },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: FLOAT_SPACING.sm,
    marginHorizontal: FLOAT_SPACING.md,
    marginVertical: FLOAT_SPACING.xs,
    padding: FLOAT_SPACING.sm,
    borderRadius: FLOAT_RADII.sm,
    borderWidth: 1,
  },
  consentBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center" },
  list: { padding: FLOAT_SPACING.md, gap: FLOAT_SPACING.sm, flexGrow: 1 },
  emptyWrap: { gap: FLOAT_SPACING.md, paddingVertical: FLOAT_SPACING.sm },
  emptyHero: { alignItems: "center", gap: FLOAT_SPACING.sm },
  emptyGreeting: { fontSize: 20, fontWeight: "700", textAlign: "center" },
  emptyBody: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  capRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: FLOAT_SPACING.xs, marginTop: FLOAT_SPACING.xs },
  promptStack: { gap: FLOAT_SPACING.sm },
  bubble: { maxWidth: "84%", borderRadius: FLOAT_RADII.md, borderWidth: 1, padding: FLOAT_SPACING.md, gap: FLOAT_SPACING.xs },
  citeRow: { flexDirection: "row", flexWrap: "wrap", gap: FLOAT_SPACING.xs, marginTop: FLOAT_SPACING.xs },
  whyBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center" },
  composerBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: FLOAT_SPACING.sm,
    padding: FLOAT_SPACING.sm,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: FLOAT_SPACING.minTouchTarget,
    maxHeight: 110,
    fontSize: 15,
    paddingHorizontal: FLOAT_SPACING.sm,
    paddingVertical: FLOAT_SPACING.sm,
  },
  sendBtn: {
    minWidth: FLOAT_SPACING.minTouchTarget,
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: FLOAT_RADII.md,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: FLOAT_SPACING.md,
  },
  drawerRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: FLOAT_RADII.sm,
    paddingRight: FLOAT_SPACING.xs,
  },
  drawerItem: {
    flex: 1,
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: FLOAT_SPACING.md,
    justifyContent: "center",
  },
  actionStack: { gap: FLOAT_SPACING.xs, marginTop: FLOAT_SPACING.xs },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: FLOAT_SPACING.md,
    borderRadius: FLOAT_RADII.sm,
    borderWidth: 1,
  },
  feedbackBtn: {
    minWidth: FLOAT_SPACING.minTouchTarget,
    minHeight: FLOAT_SPACING.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
