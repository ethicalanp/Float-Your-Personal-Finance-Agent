"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import type {
  AccountResponse,
  BucketType,
  CategoryTaxonomyItem,
  PaymentMode,
  TransactionRecord,
} from "@float/api-client";
import { getApiClient } from "@/lib/api";
import { formatINR } from "@/lib/i18n";

export interface AddTransactionModalProps {
  open: boolean;
  onClose: () => void;
  accounts: AccountResponse[];
  defaultAccountId?: string;
  categories: CategoryTaxonomyItem[];
  recentCategories: string[];
  editingTx?: TransactionRecord | null;
  onSaved: (
    tx: TransactionRecord,
    opts: { addAnother: boolean; isEdit: boolean }
  ) => Promise<void> | void;
  onCategoryCreated?: (cat: CategoryTaxonomyItem) => void;
}

function getCurrentISTDateTimeLocal(): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  return ist.toISOString().slice(0, 16);
}

function toISTDateTimeLocal(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return getCurrentISTDateTimeLocal();
  const ist = new Date(dt.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 16);
}

function istLocalToIso(localStr: string): string | undefined {
  if (!localStr) return undefined;
  return `${localStr}:00+05:30`;
}

const BUCKET_LABELS: Record<BucketType, string> = {
  needs: "Needs",
  wants: "Wants",
  savings: "Savings",
  income: "Income",
};

const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "other", label: "Other" },
];

export default function AddTransactionModal({
  open,
  onClose,
  accounts,
  defaultAccountId,
  categories,
  recentCategories,
  editingTx,
  onSaved,
  onCategoryCreated,
}: AddTransactionModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

  const [txType, setTxType] = useState<"debit" | "credit">("debit");
  const [accountId, setAccountId] = useState<string>(defaultAccountId || "");
  const [amount, setAmount] = useState<string>("");
  const [category, setCategory] = useState<string>("Groceries");
  const [categorySearch, setCategorySearch] = useState<string>("");
  const [showNewCat, setShowNewCat] = useState<boolean>(false);
  const [newCatName, setNewCatName] = useState<string>("");
  const [newCatBucket, setNewCatBucket] = useState<BucketType>("wants");
  const [creatingCat, setCreatingCat] = useState<boolean>(false);
  const [dateTimeLocal, setDateTimeLocal] = useState<string>(getCurrentISTDateTimeLocal);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [description, setDescription] = useState<string>("");
  const [alwaysForMerchant, setAlwaysForMerchant] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingTx) {
      setTxType(editingTx.transaction_type === "credit" ? "credit" : "debit");
      setAccountId(editingTx.account_id || defaultAccountId || accounts[0]?.id || "");
      setAmount(String(editingTx.amount));
      setCategory(editingTx.category || "Groceries");
      setDateTimeLocal(toISTDateTimeLocal(editingTx.date));
      const ch = (editingTx.channel || "cash").toLowerCase();
      setPaymentMode(
        ch === "upi" || ch === "card" || ch === "other" ? ch : "cash"
      );
      setDescription(editingTx.description || "");
      setAlwaysForMerchant(false);
    } else {
      setTxType("debit");
      setAccountId(defaultAccountId || accounts[0]?.id || "");
      setAmount("");
      setCategory(recentCategories[0] || "Groceries");
      setDateTimeLocal(getCurrentISTDateTimeLocal());
      setPaymentMode("cash");
      setDescription("");
      setAlwaysForMerchant(false);
    }
    setCategorySearch("");
    setShowNewCat(false);
    setFormError(null);
    const t = setTimeout(() => amountInputRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [open, editingTx, defaultAccountId, accounts, recentCategories]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const orderedCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    const safeRecent = Array.isArray(recentCategories) ? recentCategories : [];
    const safeCats = Array.isArray(categories) ? categories : [];
    const recentOrder = new Map(safeRecent.map((c, idx) => [c.toLowerCase(), idx]));
    return safeCats
      .filter((c) => !c.is_archived)
      .filter((c) => (!q ? true : c.name.toLowerCase().includes(q) || c.bucket.includes(q)))
      .sort((a, b) => {
        const ra = recentOrder.get(a.name.toLowerCase());
        const rb = recentOrder.get(b.name.toLowerCase());
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return a.name.localeCompare(b.name);
      });
  }, [categories, recentCategories, categorySearch]);

  const parsedAmount = Number(amount);
  const amountValid = Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= 10_000_000;

  async function handleCreateCategory() {
    const clean = newCatName.trim();
    if (!clean) {
      setFormError("Enter a category name.");
      return;
    }
    setCreatingCat(true);
    setFormError(null);
    try {
      const api = getApiClient();
      const created = await api.plan.createCategory({ name: clean, bucket: newCatBucket });
      onCategoryCreated?.(created);
      setCategory(created.name);
      setNewCatName("");
      setShowNewCat(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to create category.";
      setFormError(msg);
    } finally {
      setCreatingCat(false);
    }
  }

  async function submitForm(addAnother: boolean) {
    if (submitting) return;
    setFormError(null);
    if (!amountValid) {
      setFormError("Amount must be greater than ₹0 and at most ₹1,00,00,000 (₹1 Cr).");
      return;
    }
    if (!accountId && !editingTx) {
      setFormError("Please select or create an account first.");
      return;
    }
    if (!description.trim()) {
      setFormError("Enter a note or merchant name.");
      return;
    }

    setSubmitting(true);
    try {
      const api = getApiClient();
      const idempKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      let saved: TransactionRecord;
      if (editingTx) {
        saved = await api.plan.updateTransaction(editingTx.id, {
          amount: parsedAmount,
          transaction_type: txType,
          description: description.trim(),
          category: category.trim() || "Other",
          transaction_date: istLocalToIso(dateTimeLocal),
          payment_mode: paymentMode,
          merchant: description.trim(),
          always_for_merchant: alwaysForMerchant,
        });
      } else {
        saved = await api.plan.createTransaction({
          account_id: accountId,
          amount: parsedAmount,
          transaction_type: txType,
          description: description.trim(),
          category: category.trim() || "Other",
          transaction_date: istLocalToIso(dateTimeLocal),
          payment_mode: paymentMode,
          merchant: description.trim(),
          always_for_merchant: alwaysForMerchant,
          client_request_id: idempKey,
        });
      }

      if (addAnother && !editingTx) {
        setAmount("");
        setDescription("");
        setAlwaysForMerchant(false);
        setDateTimeLocal(getCurrentISTDateTimeLocal());
        amountInputRef.current?.focus();
      }
      await onSaved(saved, { addAnother, isEdit: Boolean(editingTx) });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save transaction.";
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-tx-dialog-title"
        className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-lg overflow-y-auto bg-card border border-line sm:rounded-3xl p-5 sm:p-6 shadow-xl flex flex-col gap-4"
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div>
            <h2 id="add-tx-dialog-title" className="text-lg font-serif font-medium text-ink">
              {editingTx ? "Edit Cash Entry" : "Add Transaction"}
            </h2>
            <p className="text-xs text-mute">
              Manual entries update your balance, charts, and 50/30/20 budget actuals.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-xl p-2 text-mute hover:bg-soft hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Income / Expense Toggle */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-soft/60 p-1" role="group" aria-label="Transaction type">
          {(["debit", "credit"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => {
                setTxType(kind);
                if (kind === "credit" && category === "Groceries") {
                  setCategory("Salary");
                } else if (kind === "debit" && (category === "Salary" || category === "Other Income")) {
                  setCategory("Groceries");
                }
              }}
              className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                txType === kind
                  ? "bg-ink text-bg shadow-sm"
                  : "text-mute hover:text-ink"
              }`}
            >
              {kind === "debit" ? "Expense" : "Income"}
            </button>
          ))}
        </div>

        {/* Amount + Formatted Preview */}
        <div className="space-y-1.5">
          <label htmlFor="tx-amount" className="block text-xs font-medium text-ink">
            Amount (₹)
          </label>
          <input
            ref={amountInputRef}
            id="tx-amount"
            type="number"
            min="1"
            max="10000000"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="e.g. 450"
            className="w-full rounded-xl border border-line bg-bg px-3.5 py-2.5 text-base font-mono text-ink focus:border-accent focus:outline-none"
          />
          {amount && Number.isFinite(parsedAmount) && parsedAmount > 0 && (
            <p className="text-[11px] text-mute">
              Formatted: <span className="font-semibold text-ink">{formatINR(parsedAmount)}</span>
              {parsedAmount >= 100_000 ? ` (${formatINR(parsedAmount, { compact: true })})` : ""}
            </p>
          )}
        </div>

        {/* Account & Date/Time IST */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {!editingTx && (
            <div className="space-y-1">
              <label htmlFor="tx-account" className="block text-xs font-medium text-ink">
                Account
              </label>
              <select
                id="tx-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-xs text-ink"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={`space-y-1 ${editingTx ? "sm:col-span-2" : ""}`}>
            <label htmlFor="tx-datetime" className="block text-xs font-medium text-ink">
              Date & Time (IST)
            </label>
            <input
              id="tx-datetime"
              type="datetime-local"
              value={dateTimeLocal}
              onChange={(e) => setDateTimeLocal(e.target.value)}
              className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-xs text-ink"
            />
          </div>
        </div>

        {/* Payment Mode */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-ink">Payment Mode</span>
          <div className="grid grid-cols-4 gap-2">
            {PAYMENT_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setPaymentMode(m.value)}
                className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors ${
                  paymentMode === m.value
                    ? "border-accent bg-accent/10 text-ink"
                    : "border-line bg-bg text-mute hover:text-ink"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category Picker */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="tx-cat-search" className="text-xs font-medium text-ink">
              Category ({category})
            </label>
            <button
              type="button"
              onClick={() => setShowNewCat((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
            >
              <Plus className="h-3 w-3" />
              <span>+ New category</span>
            </button>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-mute" />
            <input
              id="tx-cat-search"
              type="text"
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              placeholder="Search categories or bucket..."
              className="w-full rounded-xl border border-line bg-bg pl-8 pr-3 py-2 text-xs text-ink"
            />
          </div>

          {showNewCat && (
            <div className="rounded-2xl border border-line bg-soft/40 p-3 space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Custom category name"
                  aria-label="New category name"
                  className="flex-1 rounded-xl border border-line bg-bg px-3 py-1.5 text-xs text-ink"
                />
                <select
                  value={newCatBucket}
                  onChange={(e) => setNewCatBucket(e.target.value as BucketType)}
                  aria-label="Category bucket"
                  className="rounded-xl border border-line bg-bg px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="needs">Needs (50%)</option>
                  <option value="wants">Wants (30%)</option>
                  <option value="savings">Savings (20%)</option>
                  <option value="income">Income</option>
                </select>
                <button
                  type="button"
                  disabled={creatingCat}
                  onClick={handleCreateCategory}
                  className="rounded-xl bg-ink px-3 py-1.5 text-xs font-semibold text-bg disabled:opacity-50"
                >
                  {creatingCat ? "Adding..." : "Add"}
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-0.5">
            {orderedCategories.map((c) => {
              const selected = category.toLowerCase() === c.name.toLowerCase();
              return (
                <button
                  key={c.id || c.name}
                  type="button"
                  onClick={() => setCategory(c.name)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                    selected
                      ? "border-accent bg-ink text-bg font-semibold"
                      : "border-line bg-bg text-ink hover:bg-soft"
                  }`}
                >
                  <span>{c.name}</span>
                  <span
                    className={`text-[10px] ${
                      selected ? "text-bg/80" : "text-mute"
                    }`}
                  >
                    {BUCKET_LABELS[c.bucket]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Note / Merchant + Always Rule */}
        <div className="space-y-2">
          <label htmlFor="tx-note" className="block text-xs font-medium text-ink">
            Note or Merchant
          </label>
          <input
            id="tx-note"
            type="text"
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Local Kirana Store, Metro recharge"
            className="w-full rounded-xl border border-line bg-bg px-3.5 py-2 text-xs text-ink"
          />
          {description.trim().length > 0 && (
            <label className="flex items-center gap-2 text-xs text-mute cursor-pointer">
              <input
                type="checkbox"
                checked={alwaysForMerchant}
                onChange={(e) => setAlwaysForMerchant(e.target.checked)}
                className="rounded border-line"
              />
              <span>
                Always categorize <strong className="text-ink">&ldquo;{description.trim()}&rdquo;</strong> as{" "}
                <strong className="text-ink">{category}</strong>
              </span>
            </label>
          )}
        </div>

        {formError && (
          <div role="alert" className="rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-xs text-bad">
            {formError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-line">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line bg-bg px-4 py-2 text-xs font-medium text-mute hover:text-ink"
          >
            Cancel
          </button>
          {!editingTx && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitForm(true)}
              className="rounded-xl border border-line bg-soft px-4 py-2 text-xs font-semibold text-ink hover:bg-soft/80 disabled:opacity-50"
            >
              Save &amp; add another
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={() => submitForm(false)}
            className="rounded-xl bg-ink px-5 py-2 text-xs font-semibold text-bg hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? "Saving..." : editingTx ? "Update Entry" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
