"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, KeyRound, ShieldAlert, Smartphone } from "lucide-react";
import { getApkReleaseInfo } from "@/lib/apk";
import { getActiveLanguage, getTranslation } from "@/lib/i18n";

export function DownloadSection() {
  const [lang, setLang] = useState<"en" | "ml" | "manglish">("en");
  useEffect(() => {
    setLang(getActiveLanguage());
  }, []);

  const t = getTranslation(lang).appDownload;
  const apk = getApkReleaseInfo();

  return (
    <section
      id="download"
      aria-labelledby="download-now-heading"
      data-testid="landing-download-section"
      className="border-t border-line/70 bg-soft/30 py-16 sm:py-20"
    >
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="rounded-3xl border border-line bg-card p-6 sm:p-10 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-4">
            <span className="cnl-kicker text-xs font-semibold text-accent uppercase tracking-wider">
              {t.kicker}
            </span>
            <h2
              id="download-now-heading"
              className="text-3xl sm:text-4xl font-serif font-normal tracking-tight text-ink"
            >
              {t.sectionTitle}
            </h2>
            <p className="text-sm sm:text-base text-mute leading-relaxed">
              {t.leadMessage}
            </p>
            <p className="text-xs font-medium text-accent">{t.androidOnlyNote}</p>

            {apk.isAvailable ? (
              <div className="pt-2 space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={apk.url}
                    download
                    data-testid="landing-apk-download-link"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-bg hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Download className="h-4 w-4" />
                    <span>{t.downloadCta}</span>
                  </a>
                  <Link
                    href="/download"
                    className="inline-flex items-center justify-center rounded-xl border border-line px-4 py-3 text-xs font-semibold text-ink hover:bg-soft transition-colors"
                  >
                    {t.releaseNotesTitle}
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-mute">
                  <span>
                    {t.versionLabel}: <strong className="text-ink">v{apk.version}</strong>
                  </span>
                  {apk.sizeMb ? (
                    <span>
                      {t.sizeLabel}: <strong className="text-ink">{apk.sizeMb} MB</strong>
                    </span>
                  ) : null}
                </div>

                {apk.sha256 ? (
                  <div className="rounded-xl border border-line bg-soft/40 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-mute uppercase tracking-wider">
                      <KeyRound className="h-3 w-3" />
                      <span>{t.sha256Label}</span>
                    </div>
                    <p
                      data-testid="landing-apk-sha256"
                      className="font-mono text-[11px] text-ink break-all select-all"
                    >
                      {apk.sha256}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : (
              <div
                data-testid="landing-apk-coming-soon"
                className="rounded-2xl border border-dashed border-line bg-soft/30 p-5 space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Smartphone className="h-4 w-4 text-accent" />
                  <span>{t.comingSoon}</span>
                </div>
                <p className="text-xs text-mute leading-relaxed">{t.comingSoonNote}</p>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-line bg-soft/30 p-5 space-y-3">
            <div className="flex items-center gap-2 text-ink">
              <ShieldAlert className="h-4 w-4 text-accent shrink-0" />
              <h3 className="text-xs font-semibold uppercase tracking-wider">
                {t.installStepsTitle}
              </h3>
            </div>
            <ol className="space-y-2.5 text-xs text-mute list-decimal list-inside leading-relaxed">
              <li>{t.installStep1}</li>
              <li>{t.installStep2}</li>
              <li>{t.installStep3}</li>
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

export default DownloadSection;
