import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type {
  AccountResponse,
  BucketType,
  CategoryTaxonomyItem,
  PaymentMode,
  TransactionRecord,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { Button, Sheet } from "@/components/ui";

export interface AddCashSheetProps {
  visible: boolean;
  onClose: () => void;
  accounts: AccountResponse[];
  categories: CategoryTaxonomyItem[];
  recentCategories: string[];
  editingTx?: TransactionRecord | null;
  onCategoryCreated?: (cat: CategoryTaxonomyItem) => void;
  onSaved: (tx: TransactionRecord, opts: { addAnother: boolean; isEdit: boolean }) => Promise<void> | void;
}

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"] as const;
const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "other", label: "Other" },
];
const BUCKETS: { value: BucketType; label: string }[] = [
  { value: "needs", label: "Needs" },
  { value: "wants", label: "Wants" },
  { value: "savings", label: "Savings" },
  { value: "income", label: "Income" },
];

function getISTInputString(offsetHours = 0): string {
  const dt = new Date(Date.now() + offsetHours * 3600_000 + 5.5 * 3600_000);
  return dt.toISOString().slice(0, 16).replace("T", " ");
}

function toISTInputString(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return getISTInputString(0);
  const ist = new Date(parsed.getTime() + 5.5 * 3600_000);
  return ist.toISOString().slice(0, 16).replace("T", " ");
}

function parseISTInputToIso(istText: string): string | null {
  const trimmed = istText.trim();
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/.exec(trimmed);
  if (!match) return null;
  const iso = `${match[1]}T${match[2]}:00+05:30`;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const now = Date.now();
  if (ms > now + 86_400_000 || ms < now - 3650 * 86_400_000) return null;
  return iso;
}

export function AddCashSheet({
  visible,
  onClose,
  accounts,
  categories,
  recentCategories,
  editingTx,
  onCategoryCreated,
  onSaved,
}: AddCashSheetProps) {
  const { palette, language } = useApp();
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemi = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const [txType, setTxType] = useState<"debit" | "credit">("debit");
  const [amountStr, setAmountStr] = useState("");
  const [category, setCategory] = useState("Groceries");
  const [catSearch, setCatSearch] = useState("");
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatBucket, setNewCatBucket] = useState<BucketType>("wants");
  const [creatingCat, setCreatingCat] = useState(false);
  const [istDateTime, setIstDateTime] = useState(() => getISTInputString(0));
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [note, setNote] = useState("");
  const [alwaysRule, setAlwaysRule] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const id = setTimeout(() => {
      if (editingTx) {
        setTxType(editingTx.transaction_type === "credit" ? "credit" : "debit");
        setAmountStr(String(editingTx.amount));
        setCategory(editingTx.category || "Groceries");
        setIstDateTime(toISTInputString(editingTx.date));
        const ch = (editingTx.channel || "cash").toLowerCase();
        setPaymentMode(ch === "upi" || ch === "card" || ch === "other" ? ch : "cash");
        setNote(editingTx.description || "");
        setAlwaysRule(false);
      } else {
        setTxType("debit");
        setAmountStr("");
        setCategory(recentCategories[0] || "Groceries");
        setIstDateTime(getISTInputString(0));
        setPaymentMode("cash");
        setNote("");
        setAlwaysRule(false);
      }
      setCatSearch("");
      setShowNewCat(false);
      setErrorMsg(null);
    }, 0);
    return () => clearTimeout(id);
  }, [visible, editingTx, recentCategories]);

  const orderedCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    const order = new Map(recentCategories.map((c, idx) => [c.toLowerCase(), idx]));
    return categories
      .filter((c) => !c.is_archived)
      .filter((c) => (!q ? true : c.name.toLowerCase().includes(q) || c.bucket.includes(q)))
      .sort((a, b) => {
        const ra = order.get(a.name.toLowerCase());
        const rb = order.get(b.name.toLowerCase());
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return a.name.localeCompare(b.name);
      });
  }, [categories, recentCategories, catSearch]);

  const parsedAmount = Number(amountStr);

  const handleKeyPress = (key: string) => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (key === "⌫") {
      setAmountStr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === ".") {
      setAmountStr((prev) => (prev.includes(".") ? prev : prev === "" ? "0." : `${prev}.`));
      return;
    }
    setAmountStr((prev) => {
      const next = prev === "0" ? key : `${prev}${key}`;
      const num = Number(next);
      if (num > 10_000_000) return prev;
      const dotIdx = next.indexOf(".");
      if (dotIdx >= 0 && next.length - dotIdx - 1 > 2) return prev;
      return next;
    });
  };

  const handleCreateCategory = async () => {
    const clean = newCatName.trim();
    if (!clean) {
      setErrorMsg("Enter a category name.");
      return;
    }
    setCreatingCat(true);
    setErrorMsg(null);
    try {
      const created = await getMobileApiClient().plan.createCategory({ name: clean, bucket: newCatBucket });
      onCategoryCreated?.(created);
      setCategory(created.name);
      setNewCatName("");
      setShowNewCat(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setCreatingCat(false);
    }
  };

  const handleSubmit = async (addAnother: boolean) => {
    if (saving) return;
    setErrorMsg(null);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10_000_000) {
      setErrorMsg("Enter an amount between ₹1 and ₹1 Cr.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      return;
    }
    if (!note.trim()) {
      setErrorMsg("Enter a short note or merchant name.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      return;
    }
    const isoDate = parseISTInputToIso(istDateTime);
    if (!isoDate) {
      setErrorMsg("Enter IST date & time as YYYY-MM-DD HH:mm (within -10y to +1d).");
      return;
    }

    setSaving(true);
    try {
      const api = getMobileApiClient();
      let saved: TransactionRecord;
      if (editingTx) {
        saved = await api.plan.updateTransaction(editingTx.id, {
          amount: parsedAmount,
          transaction_type: txType,
          description: note.trim(),
          category,
          transaction_date: isoDate,
          payment_mode: paymentMode,
          merchant: note.trim(),
          always_for_merchant: alwaysRule,
        });
      } else {
        let accList = accounts;
        if (accList.length === 0) {
          const createdAcc = await api.plan.createAccount({
            name: "Cash Wallet",
            account_type: "savings",
            institution_name: "Cash",
            currency: "INR",
            initial_balance: 0,
          });
          accList = [createdAcc];
        }
        saved = await api.plan.createTransaction({
          account_id: accList[0].id,
          amount: parsedAmount,
          transaction_type: txType,
          description: note.trim(),
          category,
          transaction_date: isoDate,
          payment_mode: paymentMode,
          merchant: note.trim(),
          always_for_merchant: alwaysRule,
          client_request_id: `mob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        });
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      if (addAnother && !editingTx) {
        setAmountStr("");
        setNote("");
        setAlwaysRule(false);
        setIstDateTime(getISTInputString(0));
      }
      await onSaved(saved, { addAnother, isEdit: Boolean(editingTx) });
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title={editingTx ? "Edit Cash Entry" : "Add Cash / Transaction"}
      onClose={onClose}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Income / Expense Toggle */}
        <View style={styles.row} accessibilityRole="radiogroup">
          {(["debit", "credit"] as const).map((kind) => {
            const active = txType === kind;
            return (
              <Pressable
                key={kind}
                onPress={() => {
                  setTxType(kind);
                  if (kind === "credit" && category === "Groceries") setCategory("Salary");
                  if (kind === "debit" && (category === "Salary" || category === "Other Income")) setCategory("Groceries");
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                style={[
                  styles.toggleBtn,
                  {
                    backgroundColor: active ? palette.ink : palette.card,
                    borderColor: active ? palette.ink : palette.cardLine,
                  },
                ]}
              >
                <Text style={{ color: active ? palette.card : palette.ink, fontSize: 13, fontFamily: fontSemi }}>
                  {kind === "debit" ? "Expense" : "Income"}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* INR Display + Compact Lakh/Crore Preview */}
        <View style={[styles.amountBox, { borderColor: palette.cardLine, backgroundColor: palette.cardSoft }]}>
          <Text style={[styles.amountValue, { color: palette.ink, fontFamily: fontSemi }]}>
            ₹ {amountStr || "0"}
          </Text>
          {Number.isFinite(parsedAmount) && parsedAmount > 0 && (
            <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
              {formatINR(parsedAmount)}
              {parsedAmount >= 100_000 ? ` (${formatINR(parsedAmount, { compact: true })})` : ""}
            </Text>
          )}
        </View>

        {/* ₹ Numeric Keypad */}
        <View style={styles.keypad}>
          {KEYPAD_KEYS.map((k) => (
            <Pressable
              key={k}
              onPress={() => handleKeyPress(k)}
              accessibilityRole="button"
              accessibilityLabel={k === "⌫" ? "Backspace" : `Digit ${k}`}
              testID={`keypad-${k === "⌫" ? "back" : k === "." ? "dot" : k}`}
              style={[styles.keyBtn, { borderColor: palette.cardLine, backgroundColor: palette.card }]}
            >
              <Text style={{ color: palette.ink, fontSize: 18, fontFamily: fontSemi }}>{k}</Text>
            </Pressable>
          ))}
        </View>

        {/* Category Chips + Search + New Category */}
        <View style={styles.rowBetween}>
          <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontSemi }}>
            Category ({category})
          </Text>
          <Pressable
            onPress={() => setShowNewCat((p) => !p)}
            accessibilityRole="button"
            style={styles.minTouch}
          >
            <Text style={{ color: palette.accent, fontSize: 12, fontFamily: fontSemi }}>+ New category</Text>
          </Pressable>
        </View>

        <TextInput
          value={catSearch}
          onChangeText={setCatSearch}
          placeholder="Search categories..."
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Search categories"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink, fontFamily: fontBody }]}
        />

        {showNewCat && (
          <View style={[styles.newCatBox, { borderColor: palette.cardLine, backgroundColor: palette.cardSoft }]}>
            <TextInput
              value={newCatName}
              onChangeText={setNewCatName}
              placeholder="New category name"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="New category name"
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink, fontFamily: fontBody }]}
            />
            <View style={styles.chipWrap}>
              {BUCKETS.map((b) => (
                <Pressable
                  key={b.value}
                  onPress={() => setNewCatBucket(b.value)}
                  accessibilityRole="button"
                  style={[
                    styles.chip,
                    {
                      borderColor: newCatBucket === b.value ? palette.accent : palette.cardLine,
                      backgroundColor: newCatBucket === b.value ? palette.ink : palette.card,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: newCatBucket === b.value ? palette.card : palette.ink,
                      fontSize: 11,
                      fontFamily: fontSemi,
                    }}
                  >
                    {b.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Button
              label={creatingCat ? "Adding..." : "Create Category"}
              onPress={handleCreateCategory}
              loading={creatingCat}
            />
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
          {orderedCategories.map((c) => {
            const selected = c.name.toLowerCase() === category.toLowerCase();
            return (
              <Pressable
                key={c.id || c.name}
                onPress={() => setCategory(c.name)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[
                  styles.chip,
                  {
                    borderColor: selected ? palette.ink : palette.cardLine,
                    backgroundColor: selected ? palette.ink : palette.card,
                  },
                ]}
              >
                <Text style={{ color: selected ? palette.card : palette.ink, fontSize: 12, fontFamily: fontSemi }}>
                  {c.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* IST Date & Time Picker */}
        <Text style={{ color: palette.ink, fontSize: 12, fontFamily: fontSemi }}>Date & Time (IST)</Text>
        <View style={styles.chipWrap}>
          {[
            { label: "Now", offset: 0 },
            { label: "-1h", offset: -1 },
            { label: "Yesterday", offset: -24 },
          ].map((p) => (
            <Pressable
              key={p.label}
              onPress={() => setIstDateTime(getISTInputString(p.offset))}
              accessibilityRole="button"
              style={[styles.chip, { borderColor: palette.cardLine, backgroundColor: palette.cardSoft }]}
            >
              <Text style={{ color: palette.ink, fontSize: 11, fontFamily: fontSemi }}>{p.label}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          value={istDateTime}
          onChangeText={setIstDateTime}
          placeholder="YYYY-MM-DD HH:mm"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="IST date and time"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink, fontFamily: fontBody }]}
        />

        {/* Payment Mode */}
        <Text style={{ color: palette.ink, fontSize: 12, fontFamily: fontSemi }}>Payment Mode</Text>
        <View style={styles.row}>
          {PAYMENT_MODES.map((m) => {
            const active = paymentMode === m.value;
            return (
              <Pressable
                key={m.value}
                onPress={() => setPaymentMode(m.value)}
                accessibilityRole="button"
                style={[
                  styles.modeBtn,
                  {
                    borderColor: active ? palette.accent : palette.cardLine,
                    backgroundColor: active ? palette.cardSoft : palette.card,
                  },
                ]}
              >
                <Text style={{ color: palette.ink, fontSize: 12, fontFamily: fontSemi }}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Note / Merchant + Always Rule */}
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Note or merchant (e.g. Kirana, Auto)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Note or merchant"
          testID="cash-note-input"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink, fontFamily: fontBody }]}
        />

        {note.trim().length > 0 && (
          <Pressable
            onPress={() => setAlwaysRule((p) => !p)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: alwaysRule }}
            style={styles.ruleRow}
          >
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: alwaysRule ? palette.accent : palette.cardLine,
                  backgroundColor: alwaysRule ? palette.accent : "transparent",
                },
              ]}
            />
            <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody, flex: 1 }}>
              Always categorize &ldquo;{note.trim()}&rdquo; as {category}
            </Text>
          </Pressable>
        )}

        {errorMsg && (
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 12, fontFamily: fontBody }}>
            {errorMsg}
          </Text>
        )}

        <View style={styles.actions}>
          {!editingTx && (
            <Button
              label="Save & add another"
              variant="secondary"
              onPress={() => handleSubmit(true)}
              loading={saving}
            />
          )}
          <Button
            label={saving ? "Saving..." : editingTx ? "Update Entry" : "Save"}
            onPress={() => handleSubmit(false)}
            loading={saving}
          />
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scrollContent: { gap: FLOAT_SPACING.sm, paddingBottom: 20 },
  row: { flexDirection: "row", gap: 8 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  minTouch: { minHeight: 40, justifyContent: "center", paddingHorizontal: 4 },
  toggleBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  amountBox: {
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    padding: FLOAT_SPACING.sm,
    alignItems: "center",
    gap: 2,
  },
  amountValue: { fontSize: 26, fontVariant: ["tabular-nums"] },
  keypad: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  keyBtn: {
    width: "31.5%",
    minHeight: 46,
    borderRadius: FLOAT_RADII.sm,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  newCatBox: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    padding: 10,
    gap: 8,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chipScroll: { gap: 8, paddingVertical: 2 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: "center",
  },
  modeBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: FLOAT_RADII.sm,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  ruleRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5 },
  actions: { gap: 8, marginTop: 4 },
});
