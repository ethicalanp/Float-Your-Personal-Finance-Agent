"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowDownToLine, Smartphone, X } from "lucide-react";
import { getApkReleaseInfo, isIosUserAgent } from "@/lib/apk";
import { getActiveLanguage, getTranslation } from "@/lib/i18n";

const EXCLUDED_ROUTES = [
  "/download",
  "/login",
  "/signup",
  "/terms",
  "/privacy",
  "/security",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
];

const AUTHENTICATED_ROUTE_PREFIXES = [
  "/home",
  "/protect",
  "/borrow",
  "/assistant",
  "/settings",
  "/plan",
  "/transactions",
  "/profile",
];

const DISMISS_KEY = "float_get_app_dismissed_until";
const SESSION_SHOWN_KEY = "float_get_app_session_shown";
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

function isExcludedRoute(path: string | null): boolean {
  if (!path) return true;
  return EXCLUDED_ROUTES.some((excluded) => path === excluded || path.startsWith(`${excluded}/`));
}

function isAuthenticatedRoute(path: string | null): boolean {
  if (!path) return false;
  return AUTHENTICATED_ROUTE_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );
}

export function getVersionSeenKey(version: string): string {
  return `float_apk_prompt_seen_v_${version}`;
}

export interface GetAppPromptProps {
  /** Optional override for unit tests to evaluate a route without Next router */
  testPathname?: string;
  /** Optional override for unit tests to simulate iOS user agent */
  testIsIos?: boolean;
  /** Optional override for unit tests to bypass initial-mount skip */
  testImmediate?: boolean;
}

export function GetAppPrompt({
  testPathname,
  testIsIos,
  testImmediate = false,
}: GetAppPromptProps = {}) {
  const routerPathname = usePathname();
  const pathname = testPathname ?? routerPathname;
  const [isVisible, setIsVisible] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [lang, setLang] = useState<"en" | "ml" | "manglish">("en");
  const initialMountPath = useRef<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const inMemorySeenRef = useRef<Set<string>>(new Set());

  // Reads NEXT_PUBLIC_APK_URL, NEXT_PUBLIC_APK_VERSION, NEXT_PUBLIC_APK_SHA256, NEXT_PUBLIC_APK_SIZE_MB
  const apk = getApkReleaseInfo();
  const t = getTranslation(lang).appDownload;

  useEffect(() => {
    setLang(getActiveLanguage());
    setIsIos(testIsIos ?? isIosUserAgent());
  }, [testIsIos]);

  const handleDismiss = useCallback(() => {
    const versionKey = getVersionSeenKey(apk.version);
    inMemorySeenRef.current.add(versionKey);
    setIsVisible(false);
    try {
      window.localStorage.setItem(versionKey, "1");
      window.localStorage.setItem(DISMISS_KEY, (Date.now() + FOURTEEN_DAYS_MS).toString());
    } catch {
      // localStorage unavailable; in-memory state still prevents re-showing
    }
    if (previousFocusRef.current && typeof previousFocusRef.current.focus === "function") {
      previousFocusRef.current.focus();
    }
  }, [apk.version]);

  useEffect(() => {
    if (!testImmediate) {
      if (initialMountPath.current === null) {
        initialMountPath.current = pathname;
        return;
      }
      if (pathname === initialMountPath.current) {
        return;
      }
    }

    if (isExcludedRoute(pathname) || !isAuthenticatedRoute(pathname)) {
      setIsVisible(false);
      return;
    }

    const versionKey = getVersionSeenKey(apk.version);
    if (inMemorySeenRef.current.has(versionKey)) {
      return;
    }

    try {
      if (window.localStorage.getItem(versionKey) === "1") {
        return;
      }
      const dismissedUntil = window.localStorage.getItem(DISMISS_KEY);
      if (dismissedUntil && Number(dismissedUntil) > Date.now()) {
        return;
      }
    } catch {
      // Render cleanly even if localStorage throws
    }

    try {
      if (window.sessionStorage.getItem(SESSION_SHOWN_KEY) === "true") {
        return;
      }
      window.sessionStorage.setItem(SESSION_SHOWN_KEY, "true");
    } catch {
      // Ignore sessionStorage errors
    }

    inMemorySeenRef.current.add(versionKey);
    try {
      window.localStorage.setItem(versionKey, "1");
    } catch {
      // Ignore storage write errors
    }

    previousFocusRef.current =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    setIsVisible(true);
  }, [pathname, apk.version, testImmediate]);

  useEffect(() => {
    if (!isVisible) return;

    const dialog = dialogRef.current;
    if (dialog) {
      const focusable = dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length > 0) {
        focusable[0].focus();
      } else {
        dialog.focus();
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        handleDismiss();
        return;
      }

      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }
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

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isVisible, handleDismiss]);

  if (!isVisible) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="get-app-modal-title"
      aria-describedby="get-app-modal-desc"
      tabIndex={-1}
      data-testid="get-app-prompt"
      className="fixed bottom-4 right-4 z-50 w-[calc(100%-2rem)] max-w-md rounded-2xl border border-line bg-card/95 backdrop-blur-md p-5 shadow-2xl space-y-4 transition-all duration-300 ease-out motion-reduce:transition-none focus:outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h2 id="get-app-modal-title" className="text-base font-semibold text-ink">
              {t.kicker}
            </h2>
            <p id="get-app-modal-desc" className="text-xs text-mute mt-0.5 leading-relaxed">
              {t.leadMessage}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={t.dismissLabel}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-mute hover:bg-soft hover:text-ink transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="rounded-xl border border-line bg-soft/40 p-3 text-xs text-mute space-y-1">
        {isIos ? (
          <p data-testid="get-app-ios-only" className="font-medium text-ink">
            {t.iosOnlyNote || "Android only for now"}
          </p>
        ) : apk.isAvailable ? (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {t.versionLabel}: <strong className="text-ink">v{apk.version}</strong>
              </span>
              {apk.sizeMb ? (
                <span>
                  {t.sizeLabel}: <strong className="text-ink">{apk.sizeMb} MB</strong>
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-mute">{t.betaNote}</p>
          </div>
        ) : (
          <p data-testid="get-app-coming-soon" className="font-medium text-ink">
            {t.comingSoon}
          </p>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
        {!isIos && apk.isAvailable ? (
          <a
            href={apk.url}
            download
            rel="noopener"
            aria-label={t.downloadCta}
            data-testid="get-app-download-link"
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-ink text-bg px-4 py-2.5 text-xs font-semibold hover:opacity-90 transition-opacity motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            <span>{t.downloadCta}</span>
          </a>
        ) : null}

        <button
          type="button"
          onClick={handleDismiss}
          data-testid="get-app-maybe-later"
          className="flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl border border-line bg-soft/60 text-ink px-4 py-2.5 text-xs font-semibold hover:bg-soft transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {t.maybeLater}
        </button>
      </div>
    </div>
  );
}

export default GetAppPrompt;
