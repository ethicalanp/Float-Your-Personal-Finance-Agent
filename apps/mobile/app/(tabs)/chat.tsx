import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { History, Send, Sparkles, Square, SquarePen } from "lucide-react-native";
import { fetch as expoFetch } from "expo/fetch";
import { FLOAT_RADII, FLOAT_SHADOWS, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { AssistantAction, AssistantChatResponse, CitationItem } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getAccessToken, getApiBaseUrl, getMobileApiClient } from "@/lib/api";
import { getGreetingKey } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { ChatActionsList } from "@/components/ChatActions";
import { FloatMascot } from "@/components/FloatMascot";
import { Card, Chip, EmptyState, IconButton, ListRow, Screen, SectionTitle, Sheet } from "@/components/ui";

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
  const [whyTurn, setWhyTurn] = useState<ChatTurn | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (retryCountdown <= 0) return;
    const id = setInterval(() => setRetryCountdown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [retryCountdown]);

  const bootstrap = useCallback(async () => {
    try {
      const api = getMobileApiClient();
      const me = await api.auth.getProfile().catch(() => null);
      const consentVal = (me as any)?.consent?.ai_data_processing_consent ?? (me as any)?.ai_data_processing_consent;
      setHasConsent(Boolean(consentVal));
      const list = await (api.assistant as any).getConversations?.().catch(() => []);
      if (Array.isArray(list)) setConversations(list);
    } catch {
      setHasConsent(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void bootstrap();
    }, 0);
    return () => clearTimeout(id);
  }, [bootstrap]);

  async function sendMessage(overrideText?: string) {
    const q = (overrideText ?? chatDraft).trim();
    if (!q || sending || retryCountdown > 0) return;

    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: "user", text: q };
    setTurns((prev) => [...prev, userTurn]);
    if (!overrideText) setChatDraft("");
    setErrorMsg(null);
    setSending(true);
    abortRef.current = new AbortController();

    try {
      const api = getMobileApiClient();
      const baseUrl = getApiBaseUrl();
      const token = await getAccessToken();
      let handledByStream = false;

      if (token && typeof expoFetch === "function") {
        try {
          const streamRes = await expoFetch(`${baseUrl}/api/v1/assistant/chat/stream`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              question: q,
              ...(conversationId ? { conversation_id: conversationId } : {}),
            }),
            signal: abortRef.current.signal,
          });
          if (streamRes.ok && streamRes.body) {
            handledByStream = true;
            const pendingId = `a-${Date.now()}`;
            setTurns((prev) => [...prev, { id: pendingId, role: "assistant", text: "" }]);
            const reader = streamRes.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            let partialText = "";
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const frames = buffer.split("\n\n");
              buffer = frames.pop() || "";
              for (const frame of frames) {
                const lines = frame.split("\n");
                const ev = lines.find((l) => l.startsWith("event:"))?.slice(6).trim();
                const dataRaw = lines.find((l) => l.startsWith("data:"))?.slice(5).trim();
                if (!dataRaw) continue;
                const payload = JSON.parse(dataRaw);
                if (ev === "delta") {
                  partialText += payload.delta || "";
                  setTurns((prev) => prev.map((tItem) => (tItem.id === pendingId ? { ...tItem, text: partialText } : tItem)));
                } else if (ev === "done") {
                  if (payload.conversation_id) setConversationId(payload.conversation_id);
                  setTurns((prev) =>
                    prev.map((tItem) =>
                      tItem.id === pendingId
                        ? {
                            ...tItem,
                            text: payload.answer || partialText,
                            citations: payload.citations,
                            actions: payload.actions,
                            why: `Status: ${payload.status}${payload.route ? ` · Route: ${payload.route}` : ""}${payload.confidence ? ` · Confidence: ${payload.confidence}` : ""}`,
                          }
                        : tItem,
                    ),
                  );
                }
              }
            }
          }
        } catch {
          // Fall back cleanly to non-streaming /chat when streaming is disabled or unavailable
        }
      }

      if (!handledByStream) {
        const res: AssistantChatResponse = await api.assistant.chat({
          question: q,
          ...(conversationId ? { conversation_id: conversationId } : {}),
        } as any);
        const anyRes = res as any;
        if (anyRes.conversation_id) setConversationId(anyRes.conversation_id);
        setTurns((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: res.answer,
            citations: res.citations,
            actions: res.actions,
            why: `Status: ${res.status}${anyRes.route ? ` · Route: ${anyRes.route}` : ""}${anyRes.confidence ? ` · Confidence: ${anyRes.confidence}` : ""}`,
          },
        ]);
      }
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
              <SectionTitle>Suggested prompts</SectionTitle>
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
            <ChatActionsList actions={item.actions} />
            {item.why && (
              <Pressable accessibilityRole="button" onPress={() => setWhyTurn(item)} style={styles.whyBtn}>
                <Text style={{ color: palette.ocean, fontSize: 12, fontWeight: "600", fontFamily: fontSemiBold }}>
                  {t.chat.whyAnswer}
                </Text>
              </Pressable>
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
        {conversations.length === 0 ? (
          <EmptyState title="No saved conversations yet" body="Start a chat to see your history here." mascotState="idle" />
        ) : (
          conversations.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              onPress={() => {
                setConversationId(c.id);
                setDrawerOpen(false);
              }}
              style={[styles.drawerItem, { backgroundColor: palette.cardSoft }]}
            >
              <Text style={{ color: palette.ink, fontWeight: "600", fontFamily: fontSemiBold }}>
                {c.title || "Conversation"}
              </Text>
            </Pressable>
          ))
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
  drawerItem: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: FLOAT_SPACING.md,
    justifyContent: "center",
  },
});
