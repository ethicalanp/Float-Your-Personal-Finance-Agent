"use client";

import { openUpgradeSheet } from "@/lib/entitlements";

interface UsageMeterProps {
  label: string;
  used: number;
  limit: number;
  resetsAt?: string | null;
  feature?: string;
}

export function UsageMeter({ label, used, limit, resetsAt, feature }: UsageMeterProps) {
  const safeLimit = Math.max(1, limit);
  const pct = Math.min(100, Math.round((used / safeLimit) * 100));
  const atLimit = used >= limit;

  return (
    <div
      className="rounded-lg border border-line bg-bg/60 px-3 py-2 text-xs"
      data-testid={feature ? `usage-meter-${feature}` : "usage-meter"}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-ink">
          {used} of {limit} {label} used
        </span>
        {atLimit && (
          <button
            type="button"
            onClick={() => openUpgradeSheet({ feature })}
            className="font-semibold text-accent hover:underline shrink-0"
          >
            Upgrade
          </button>
        )}
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-soft">
        <div
          className={`h-full rounded-full transition-all ${atLimit ? "bg-amber-500" : "bg-accent"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {resetsAt && atLimit && (
        <p className="mt-1 text-[11px] text-mute">
          Resets on {new Date(resetsAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}
        </p>
      )}
    </div>
  );
}
