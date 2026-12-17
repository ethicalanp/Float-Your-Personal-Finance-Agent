"use client";

import { Sparkles } from "lucide-react";

export function PremiumChip({ label = "Premium" }: { label?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent"
      data-testid="premium-chip"
    >
      <Sparkles className="h-3 w-3" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
