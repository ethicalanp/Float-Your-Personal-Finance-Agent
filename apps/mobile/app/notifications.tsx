import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { NotificationItemResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatISTDate } from "@/lib/format";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SectionTitle, Skeleton } from "@/components/ui";

export default function NotificationsScreen() {
  const { palette } = useApp();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<NotificationItemResponse[]>([]);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      setItems(await getMobileApiClient().recurring.listNotifications());
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const markRead = async (id: string) => {
    try {
      await getMobileApiClient().recurring.markNotificationRead(id);
      setItems((prev) => prev.map((x) => (x.id === id ? { ...x, is_read: true } : x)));
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const toggleEmailReminders = async (val: boolean) => {
    setEmailEnabled(val);
    if (val) {
      try {
        const res = await getMobileApiClient().billing.enableEmailReminders();
        setEmailEnabled(res.email_reminders_enabled);
      } catch (err) {
        setEmailEnabled(false);
        setErrorMsg(mapApiError(err).message);
      }
    }
  };

  return (
    <Screen>
      <ScreenHeader title="Notifications" subtitle="Bill reminders & account alerts" />

      <Card>
        <View style={styles.rowBetween}>
          <Text style={[styles.body, { color: palette.ink, flex: 1 }]}>Email bill reminders (Premium)</Text>
          <Switch value={emailEnabled} onValueChange={toggleEmailReminders} accessibilityLabel="Email bill reminders" />
        </View>
      </Card>

      {loading && <Skeleton height={100} />}
      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}

      <SectionTitle>Recent Alerts</SectionTitle>
      {!loading && items.length === 0 ? (
        <Card>
          <EmptyState title="All caught up" body="No bill or account notifications right now." />
        </Card>
      ) : (
        items.map((n) => (
          <Card key={n.id}>
            <View style={styles.rowBetween}>
              <Badge label={n.is_read ? "Read" : "Unread"} tone={n.is_read ? "neutral" : "warn"} />
              <Text style={[styles.caption, { color: palette.mute }]}>{formatISTDate(n.created_at)}</Text>
            </View>
            <Text style={[styles.body, { color: palette.ink, marginTop: 6 }]}>{n.message}</Text>
            {!n.is_read && (
              <View style={{ marginTop: 8 }}>
                <Button label="Mark as read" variant="secondary" onPress={() => void markRead(n.id)} />
              </View>
            )}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  body: { fontSize: 14, lineHeight: 20, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  caption: { fontSize: 12, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
