import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import type { AssistantChatResponse, CitationItem } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { FloatMascot } from "@/components/FloatMascot";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { OfflineBanner } from "@/components/OfflineBanner";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  citations?: CitationItem[];
  why?: string;
}

export default function ChatScreen() {
  const router = useRouter();
  const { palette, t, chatDraft, setChatDraft } = useApp();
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
          why: `Status: ${res.status}${anyRes.route ? ` · Route: ${anyRes.route}` : ""}${anyRes.confidence ? ` · Confidence: ${anyRes.confidence}` : ""}`,
        },
      ]);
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <OfflineBanner />
      <View style={[styles.topBar, { borderBottomColor: palette.line }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Conversations"
          testID="chat-drawer-btn"
          onPress={() => setDrawerOpen(true)}
          style={styles.topBtn}
        >
          <Text style={{ color: palette.ink, fontWeight: "600" }}>Chats</Text>
        </Pressable>
        <View style={styles.titleRow}>
          <FloatMascot state={sending ? "thinking" : errorMsg ? "alert" : "idle"} size="sm" />
          <Text style={[styles.title, { color: palette.ink }]}>{t.chat.title}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.chat.newChat}
          onPress={() => {
            setConversationId(undefined);
            setTurns([]);
          }}
          style={styles.topBtn}
        >
          <Text style={{ color: palette.accent, fontWeight: "600" }}>{t.chat.newChat}</Text>
        </Pressable>
      </View>

      <Text style={[styles.disclosure, { color: palette.mute }]}>{t.chat.disclosure}</Text>

      {hasConsent === false && (
        <View
          accessibilityRole="alert"
          testID="consent-gate-banner"
          style={[styles.banner, { backgroundColor: palette.soft, borderColor: palette.warn }]}
        >
          <Text style={{ color: palette.ink, fontSize: 13, flex: 1 }}>{t.chat.consentBanner}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/consent")}
            style={styles.consentBtn}
          >
            <Text style={{ color: palette.accent, fontWeight: "700" }}>{t.chat.grantConsent}</Text>
          </Pressable>
        </View>
      )}

      {errorMsg && (
        <View
          accessibilityRole="alert"
          testID="chat-error"
          style={[styles.banner, { backgroundColor: palette.soft, borderColor: palette.bad }]}
        >
          <Text style={{ color: palette.bad, fontSize: 13, flex: 1 }}>
            {retryCountdown > 0 ? `${errorMsg} (${retryCountdown}s)` : errorMsg}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => sendMessage(turns[turns.length - 1]?.text)}>
            <Text style={{ color: palette.accent, fontWeight: "700" }}>{t.chat.retry}</Text>
          </Pressable>
        </View>
      )}

      <FlatList
        data={turns}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <View
            style={[
              styles.bubble,
              {
                alignSelf: item.role === "user" ? "flex-end" : "flex-start",
                backgroundColor: item.role === "user" ? palette.accent : palette.card,
                borderColor: palette.cardLine,
              },
            ]}
          >
            <Text style={{ color: item.role === "user" ? "#ffffff" : palette.ink, fontSize: 14, lineHeight: 20 }}>
              {item.text}
            </Text>
            {item.citations && item.citations.length > 0 && (
              <View style={styles.citeRow}>
                {item.citations.map((c, idx) => (
                  <View key={idx} style={[styles.citeChip, { backgroundColor: palette.cardSoft }]}>
                    <Text style={{ color: palette.agent, fontSize: 11, fontWeight: "600" }}>{c.source_title}</Text>
                  </View>
                ))}
              </View>
            )}
            {item.why && (
              <Pressable accessibilityRole="button" onPress={() => setWhyTurn(item)} style={styles.whyBtn}>
                <Text style={{ color: palette.agent, fontSize: 12, fontWeight: "600" }}>{t.chat.whyAnswer}</Text>
              </Pressable>
            )}
          </View>
        )}
      />

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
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
            style={[styles.input, { color: palette.ink }]}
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
              <ActivityIndicator color="#ffffff" size="small" />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              testID="chat-send-btn"
              disabled={!chatDraft.trim() || hasConsent === false || retryCountdown > 0}
              onPress={() => sendMessage()}
              style={[styles.sendBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={{ color: "#ffffff", fontWeight: "700" }}>Send</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>

      <BottomSheetModal visible={drawerOpen} title="Conversations" onClose={() => setDrawerOpen(false)}>
        {conversations.length === 0 ? (
          <Text style={{ color: palette.cardMute }}>No saved conversations yet.</Text>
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
              <Text style={{ color: palette.ink, fontWeight: "600" }}>{c.title || "Conversation"}</Text>
            </Pressable>
          ))
        )}
      </BottomSheetModal>

      <BottomSheetModal visible={Boolean(whyTurn)} title={t.chat.whyAnswer} onClose={() => setWhyTurn(null)}>
        <Text style={{ color: palette.ink, fontSize: 14 }}>{whyTurn?.why}</Text>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1 },
  topBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center", paddingHorizontal: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 16, fontWeight: "700" },
  disclosure: { fontSize: 11, textAlign: "center", paddingVertical: 4 },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, margin: 12, padding: 10, borderRadius: FLOAT_RADII.sm, borderWidth: 1 },
  consentBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center" },
  list: { padding: 14, gap: 10, flexGrow: 1 },
  bubble: { maxWidth: "84%", borderRadius: FLOAT_RADII.md, borderWidth: 1, padding: 12, gap: 6 },
  citeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  citeChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: FLOAT_RADII.pill },
  whyBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center" },
  composerBar: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, borderTopWidth: 1 },
  input: { flex: 1, minHeight: FLOAT_SPACING.minTouchTarget, maxHeight: 110, fontSize: 15, paddingHorizontal: 10, paddingVertical: 8 },
  sendBtn: { minWidth: 64, minHeight: FLOAT_SPACING.minTouchTarget, borderRadius: FLOAT_RADII.md, justifyContent: "center", alignItems: "center", paddingHorizontal: 14 },
  drawerItem: { minHeight: FLOAT_SPACING.minTouchTarget, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, justifyContent: "center" },
});
