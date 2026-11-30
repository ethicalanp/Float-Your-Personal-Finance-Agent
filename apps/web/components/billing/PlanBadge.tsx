"use client";

import { Crown } from "lucide-react";

interface PlanBadgeProps {
  plan?: string | null;
  onClick?: () => void;
}

export function PlanBadge({ plan, onClick }: PlanBadgeProps) {
  const isPremium = plan === "premium_annual";
  const label = isPremium ? "Premium" : "Free";

  const baseClass = isPremium
    ? "inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent border border-accent/30"
    : "inline-flex items-center gap-1 rounded-full bg-soft px-2 py-0.5 text-[11px] font-medium text-mute border border-line";

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} hover:opacity-90 transition-opacity`}
        data-testid="plan-badge"
      >
        {isPremium && <Crown className="h-3 w-3" aria-hidden="true" />}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span className={baseClass} data-testid="plan-badge">
      {isPremium && <Crown className="h-3 w-3" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}
