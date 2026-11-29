"use client";

import { useCallback, useEffect, useState } from "react";
import { Crown, Receipt } from "lucide-react";
import { InvoiceItemResponse, SubscriptionResponse } from "@float/api-client";
import { getApiClient } from "@/lib/api";
import { dispatchEntitlementsUpdated, openUpgradeSheet, useEntitlements } from "@/lib/entitlements";
import { formatINR, formatISTDate } from "@/lib/i18n";
import { PlanBadge } from "./PlanBadge";
import { UsageMeter } from "./UsageMeter";

export function SubscriptionSection() {
  const { entitlements, reload } = useEntitlements();
  const [sub, setSub] = useState<SubscriptionResponse | null>(null);
  const [invoices, setInvoices] = useState<InvoiceItemResponse[]>([]);
  const [cancelling, setCancelling] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    try {
      const api = getApiClient();
      const [s, inv] = await Promise.all([api.billing.getSubscription(), api.billing.listInvoices()]);
      if (s && typeof s.status === "string") setSub(s);
      setInvoices(Array.isArray(inv) ? inv : []);
    } catch {
      // ignore if unauthenticated
    }
  }, []);

  useEffect(() => {
    void loadBilling();
    const onUpdate = () => {
      void loadBilling();
    };
    window.addEventListener("float_entitlements_updated", onUpdate);
    return () => window.removeEventListener("float_entitlements_updated", onUpdate);
  }, [loadBilling]);

  async function handleCancel() {
    setCancelling(true);
    setStatusMsg(null);
    try {
      const updated = await getApiClient().billing.cancelSubscription();
      setSub(updated);
      dispatchEntitlementsUpdated();
      await reload();
      setStatusMsg("Renewal cancelled. You keep Premium access until your current period ends.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Unable to cancel subscription.");
    } finally {
      setCancelling(false);
    }
  }

  const isPremium = entitlements?.plan === "premium_annual";

  return (
    <section
      id="subscription"
      data-testid="subscription-settings-section"
      className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Crown className="h-5 w-5 text-accent" />
          <h3 className="text-base font-serif font-medium text-ink">Subscription</h3>
          <PlanBadge plan={entitlements?.plan} />
        </div>
        {!isPremium ? (
          <button
            type="button"
            onClick={() => openUpgradeSheet()}
            data-testid="settings-upgrade-button"
            className="rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            Upgrade to Premium
          </button>
        ) : (
          !sub?.cancel_at_period_end && (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancel}
              data-testid="settings-cancel-subscription"
              className="rounded-xl border border-line px-3 py-1.5 text-xs font-medium text-mute hover:bg-soft hover:text-ink disabled:opacity-50"
            >
              {cancelling ? "Cancelling..." : "Cancel Renewal"}
            </button>
          )
        )}
      </div>

      <div className="text-xs text-mute space-y-1">
        {isPremium && entitlements?.renews_at ? (
          <p>
            Active until <span className="font-semibold text-ink">{formatISTDate(entitlements.renews_at, "medium")}</span>
            {sub?.cancel_at_period_end ? " (will not renew)" : " (no auto-renewal)"}.
          </p>
        ) : (
          <p>You are on the Free plan. Safety tools and existing data are always included.</p>
        )}
      </div>

      {entitlements && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <UsageMeter
            label="uploads this month"
            used={entitlements.usage.uploads_per_month}
            limit={entitlements.limits.uploads_per_month}
            resetsAt={entitlements.resets_at.uploads_per_month}
            feature="uploads_per_month"
          />
          <UsageMeter
            label="Float.ai messages today"
            used={entitlements.usage.chat_per_day}
            limit={entitlements.limits.chat_per_day}
            resetsAt={entitlements.resets_at.chat_per_day}
            feature="chat_per_day"
          />
        </div>
      )}

      {statusMsg && (
        <p role="status" className="rounded-xl bg-soft/60 px-3 py-2 text-xs text-ink">
          {statusMsg}
        </p>
      )}

      <div className="space-y-2 pt-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Receipt className="h-3.5 w-3.5 text-mute" />
          <span>Invoices</span>
        </div>
        {invoices.length === 0 ? (
          <p className="text-xs text-mute">No invoices yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line text-xs">
            {invoices.map((inv) => (
              <li key={inv.invoice_number} className="flex items-center justify-between px-3 py-2">
                <div>
                  <span className="font-mono font-medium text-ink">{inv.invoice_number}</span>
                  <span className="ml-2 text-mute">{formatISTDate(inv.issued_at, "short")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{formatINR(inv.amount_paise / 100)}</span>
                  <span className="rounded-full bg-soft px-2 py-0.5 text-[10px] uppercase text-mute">
                    {inv.status}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
