"use client";

import { ReactNode } from "react";
import { Lock } from "lucide-react";
import { openUpgradeSheet } from "@/lib/entitlements";
import { PremiumChip } from "./PremiumChip";

interface PremiumGateProps {
  allowed: boolean;
  feature: string;
  title: string;
  description?: string;
  children: ReactNode;
}

export function PremiumGate({ allowed, feature, title, description, children }: PremiumGateProps) {
  if (allowed) {
    return <>{children}</>;
  }

  return (
    <div
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-line bg-soft/40 p-3 text-xs"
      data-testid={`premium-gate-${feature}`}
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
          <span className="font-semibold text-ink">{title}</span>
          <PremiumChip />
        </div>
        {description && <p className="text-mute">{description}</p>}
      </div>
      <button
        type="button"
        onClick={() => openUpgradeSheet({ feature })}
        className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
      >
        View Premium
      </button>
    </div>
  );
}
