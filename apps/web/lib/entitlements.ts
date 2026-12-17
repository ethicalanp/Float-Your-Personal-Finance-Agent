"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, EntitlementsResponse } from "@float/api-client";
import { getApiClient } from "./api";

const ENTITLEMENTS_EVENT = "float_entitlements_updated";
const UPGRADE_SHEET_EVENT = "float_open_upgrade_sheet";
const SESSION_PROMPTED_KEY = "float_upgrade_prompted_v1";

export function dispatchEntitlementsUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ENTITLEMENTS_EVENT));
  }
}

export function openUpgradeSheet(options?: { feature?: string; autoFromLimit?: boolean }) {
  if (typeof window === "undefined") return;
  if (options?.autoFromLimit) {
    try {
      if (sessionStorage.getItem(SESSION_PROMPTED_KEY) === "1") {
        return;
      }
      sessionStorage.setItem(SESSION_PROMPTED_KEY, "1");
    } catch {
      // ignore storage errors
    }
  }
  window.dispatchEvent(
    new CustomEvent(UPGRADE_SHEET_EVENT, {
      detail: { feature: options?.feature || null },
    })
  );
}

export function isPlanLimitError(err: unknown): err is ApiError {
  return (
    err instanceof ApiError &&
    err.status === 403 &&
    (err.code === "plan_limit_reached" || err.code === "premium_required")
  );
}

export function handlePlanLimitError(err: unknown): boolean {
  if (!isPlanLimitError(err)) return false;
  openUpgradeSheet({ feature: err.feature, autoFromLimit: true });
  return true;
}

export function useEntitlements() {
  const [entitlements, setEntitlements] = useState<EntitlementsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const data = await getApiClient().billing.getEntitlements();
      if (data && data.limits && data.usage) {
        setEntitlements(data);
      }
    } catch {
      // Unauthenticated or offline: keep null without throwing
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    const onUpdate = () => {
      void reload();
    };
    window.addEventListener(ENTITLEMENTS_EVENT, onUpdate);
    return () => window.removeEventListener(ENTITLEMENTS_EVENT, onUpdate);
  }, [reload]);

  return {
    entitlements,
    loading,
    reload,
    isPremium: entitlements?.plan === "premium_annual",
  };
}
