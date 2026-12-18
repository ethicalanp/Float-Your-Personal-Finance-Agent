"use client";

import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { parseSha256Text } from "@/lib/apk";

export interface ApkChecksumDetailsProps {
  sha256Url: string;
  initialSha256?: string;
  summaryLabel: string;
  hintText: string;
  testId?: string;
}

export function ApkChecksumDetails({
  sha256Url,
  initialSha256 = "",
  summaryLabel,
  hintText,
  testId = "apk-verify-details",
}: ApkChecksumDetailsProps) {
  const [sha256, setSha256] = useState<string>(initialSha256.trim());

  useEffect(() => {
    let cancelled = false;

    async function loadChecksum() {
      try {
        const res = await fetch(sha256Url, { cache: "no-store" });
        if (!res.ok) return;
        const text = await res.text();
        const parsed = parseSha256Text(text);
        if (!cancelled && parsed) {
          setSha256(parsed);
        }
      } catch {
        // Hide silently if checksum file is unavailable
      }
    }

    loadChecksum();
    return () => {
      cancelled = true;
    };
  }, [sha256Url]);

  if (!sha256) return null;

  return (
    <details
      data-testid={testId}
      className="rounded-xl border border-line bg-soft/40 p-3 text-xs text-mute"
    >
      <summary className="cursor-pointer select-none font-semibold text-ink inline-flex items-center gap-1.5 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-md">
        <KeyRound className="h-3.5 w-3.5 text-accent shrink-0" />
        <span>{summaryLabel}</span>
      </summary>
      <div className="mt-2 space-y-1.5 pt-2 border-t border-line/70">
        <p
          data-testid={`${testId}-value`}
          className="font-mono text-[11px] text-ink break-all select-all"
        >
          {sha256}
        </p>
        <p className="text-[11px] text-mute leading-relaxed">{hintText}</p>
      </div>
    </details>
  );
}

export default ApkChecksumDetails;
