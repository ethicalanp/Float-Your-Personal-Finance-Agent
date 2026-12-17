"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import type { AssistantAction, DraftCardAction, ScreenRouteKey } from "@float/api-client";

const ROUTE_KEY_TO_PATH: Record<ScreenRouteKey, string> = {
  plan: "/plan",
  protect: "/protect",
  borrow: "/borrow",
  profile: "/settings",
  goals: "/plan#goals",
  recurring: "/plan#recurring",
  budget: "/plan#budget",
};

const DRAFT_ENDPOINTS: Record<DraftCardAction["draft_kind"], { method: "POST" | "PUT"; url: string }> = {
  goal: { method: "POST", url: "/api/backend/api/v1/plan/goals" },
  recurring: { method: "POST", url: "/api/backend/api/v1/recurring/commitments" },
  budget: { method: "PUT", url: "/api/backend/api/v1/plan/budget" },
};

export function filterKnownActions(raw: unknown): AssistantAction[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is AssistantAction => {
    if (!item || typeof item !== "object") return false;
    const obj = item as Record<string, unknown>;
    if (obj.type === "open_screen") {
      return typeof obj.route_key === "string" && obj.route_key in ROUTE_KEY_TO_PATH && typeof obj.label === "string";
    }
    if (obj.type === "draft_card") {
      return (
        typeof obj.draft_kind === "string" &&
        obj.draft_kind in DRAFT_ENDPOINTS &&
        typeof obj.title === "string" &&
        typeof obj.summary === "string"
      );
    }
    return false;
  });
}

function DraftCardItem({ action }: { action: DraftCardAction }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleConfirm = async () => {
    setState("saving");
    setErrorMsg(null);
    const target = DRAFT_ENDPOINTS[action.draft_kind];
    try {
      const res = await fetch(target.url, {
        method: target.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action.payload || {}),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.message || `Save failed (${res.status})`);
      }
      setState("saved");
    } catch (err) {
      setState("error");
      setErrorMsg(err instanceof Error ? err.message : "Could not save draft");
    }
  };

  return (
    <div className="rounded-xl border border-line bg-soft p-3 text-xs">
      <div className="font-semibold text-ink">{action.title}</div>
      <p className="mt-0.5 text-mute">{action.summary}</p>
      <div className="mt-2 flex items-center gap-2">
        {state === "saved" ? (
          <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" /> Saved
          </span>
        ) : (
          <button
            type="button"
            disabled={state === "saving"}
            onClick={handleConfirm}
            className="rounded-lg bg-accent px-3 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {state === "saving" ? "Saving..." : "Confirm"}
          </button>
        )}
        {errorMsg && <span className="text-red-600 dark:text-red-400">{errorMsg}</span>}
      </div>
    </div>
  );
}

export function AssistantActionsList({ actions }: { actions?: unknown }) {
  const valid = filterKnownActions(actions);
  if (valid.length === 0) return null;

  return (
    <div className="space-y-2 pt-2" data-testid="assistant-actions">
      <div className="flex flex-wrap gap-2">
        {valid.map((a, idx) =>
          a.type === "open_screen" ? (
            <Link
              key={`screen-${a.route_key}-${idx}`}
              href={ROUTE_KEY_TO_PATH[a.route_key]}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-accent hover:bg-soft"
            >
              <span>{a.label}</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          ) : null
        )}
      </div>
      {valid.map((a, idx) =>
        a.type === "draft_card" ? <DraftCardItem key={`draft-${a.draft_kind}-${idx}`} action={a} /> : null
      )}
    </div>
  );
}
