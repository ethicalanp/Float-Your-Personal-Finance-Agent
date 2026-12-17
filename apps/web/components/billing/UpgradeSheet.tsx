"use client";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { ApiError } from "@float/api-client";
import { getApiClient } from "@/lib/api";
import { dispatchEntitlementsUpdated } from "@/lib/entitlements";

interface UpgradeSheetProps {
  open: boolean;
  onClose: () => void;
  highlightedFeature?: string | null;
}

const BENEFITS = [
  "30 bank statement uploads per month (from 3)",
  "200 Float.ai messages per day (from 20)",
  "24 months transaction history (from 3)",
  "Up to 50 goals, 100 recurring items & 50 SIP scenarios",
  "PDF financial reports, leak alerts & email reminders",
];

export function UpgradeSheet({ open, onClose, highlightedFeature }: UpgradeSheetProps) {
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    closeBtnRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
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

  if (!open) return null;

  async function handleCheckout() {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const api = getApiClient();
      const checkout = await api.billing.createCheckout("premium_annual");
      if (checkout.provider === "fake") {
        await api.billing.completeFakeCheckout(checkout.subscription_id);
        dispatchEntitlementsUpdated();
        setSuccessMsg("Float Premium is now active.");
        setTimeout(() => onClose(), 600);
        return;
      }
      setErrorMsg("Hosted Razorpay checkout is configured on the backend; client modal is not enabled in this build.");
    } catch (err) {
      if (err instanceof ApiError && err.code === "PAYMENT_GATEWAY_DISABLED") {
        setErrorMsg("Online checkout is currently disabled on this server.");
      } else if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Unable to start checkout right now.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-sheet-title"
        data-testid="upgrade-sheet"
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-line bg-bg p-5 shadow-xl text-ink"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="upgrade-sheet-title" className="text-lg font-bold tracking-tight">
              Float Premium
            </h2>
            <p className="mt-0.5 text-sm font-semibold text-accent">₹999/year (about ₹83/month)</p>
            <p className="text-[11px] text-mute">Inclusive of all taxes. No auto-renewal.</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close upgrade dialog"
            className="rounded-lg p-1.5 text-mute hover:bg-soft hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {highlightedFeature && (
          <p className="mt-3 rounded-lg bg-soft/70 px-3 py-2 text-xs text-ink">
            You&apos;ve reached your Free limit for{" "}
            <span className="font-semibold">{highlightedFeature.replaceAll("_", " ")}</span>. Safety tools and
            existing data always stay available.
          </p>
        )}

        <ul className="mt-4 space-y-2 text-xs text-ink">
          {BENEFITS.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="mt-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
            {successMsg}
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-mute hover:bg-soft hover:text-ink"
          >
            Not now
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleCheckout}
            data-testid="upgrade-pay-button"
            className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? "Processing..." : "Pay ₹999/year"}
          </button>
        </div>
      </div>
    </div>
  );
}
