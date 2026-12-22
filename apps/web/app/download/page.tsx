import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Smartphone, Download, ShieldCheck, Clock, ArrowRight, ShieldAlert, FileText } from "lucide-react";
import { getApkReleaseInfo } from "@/lib/apk";
import { getTranslation } from "@/lib/i18n";
import { ApkChecksumDetails } from "@/components/ApkChecksumDetails";

export default function DownloadPage() {
  const apk = getApkReleaseInfo();
  const t = getTranslation("en").appDownload;

  return (
    <div className="min-h-screen bg-bg text-ink flex flex-col">
      <Navbar />

      <main className="flex-1 py-12 sm:py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-12">
          {/* Header */}
          <div className="text-center space-y-3">
            <span className="cnl-kicker text-xs font-semibold text-accent uppercase tracking-wider">
              {t.kicker}
            </span>
            <h1 className="text-4xl font-serif font-normal tracking-tight text-ink sm:text-5xl">
              Get Float on Your Phone
            </h1>
            <p className="text-sm text-mute max-w-xl mx-auto leading-relaxed">
              {t.leadMessage}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
            {/* Android Card */}
            <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                      apk.isAvailable
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                        : "bg-soft text-mute"
                    }`}
                  >
                    <Smartphone className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-serif font-medium text-ink">Android (Direct APK)</h2>
                    <span className="text-xs text-mute">
                      {apk.isAvailable
                        ? `v${apk.version}${apk.sizeMb ? ` • ${apk.sizeMb} MB` : ""} • Android only`
                        : t.androidOnlyNote}
                    </span>
                  </div>
                </div>
                <span
                  data-testid="android-status-badge"
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    apk.isAvailable
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      : "bg-soft text-faint"
                  }`}
                >
                  {apk.isAvailable ? "AVAILABLE" : "COMING SOON"}
                </span>
              </div>

              {apk.isAvailable ? (
                <>
                  <div className="space-y-1 text-xs">
                    <p className="font-medium text-accent">{t.betaNote}</p>
                    <p className="text-mute">{t.smsOptionalNote}</p>
                  </div>

                  <a
                    href={apk.url}
                    download
                    rel="noopener"
                    aria-label={t.downloadCta}
                    data-testid="android-download-button"
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-xs font-semibold text-bg hover:opacity-90 transition-opacity motion-reduce:transition-none shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Download className="h-4 w-4" />
                    <span>{t.downloadCta}</span>
                  </a>

                  <ApkChecksumDetails
                    sha256Url={apk.sha256Url}
                    initialSha256={apk.sha256}
                    summaryLabel={t.verifyDownload}
                    hintText={t.sha256Hint}
                    testId="download-apk-verify"
                  />

                  {/* 3 Short Install Steps */}
                  <div className="space-y-3 text-xs text-mute border-t border-line pt-4">
                    <div className="flex items-start gap-2 text-ink">
                      <ShieldAlert className="h-4 w-4 text-accent shrink-0 mt-0.5" />
                      <span className="font-semibold text-[11px]">{t.installStepsTitle} (Google Play Protect may prompt)</span>
                    </div>
                    <ol className="space-y-1.5 text-[11px] text-mute list-decimal list-inside">
                      <li>{t.installStep1}</li>
                      <li>{t.installStep2}</li>
                      <li>{t.installStep3}</li>
                    </ol>
                  </div>
                </>
              ) : (
                <div className="space-y-6 text-center py-4">
                  <div className="rounded-2xl border border-dashed border-line bg-soft/20 p-8 space-y-3">
                    <Clock className="mx-auto h-10 w-10 text-mute/50" />
                    <h3 className="text-sm font-medium text-ink">{t.comingSoon}</h3>
                    <p className="text-xs text-mute max-w-xs mx-auto leading-relaxed">
                      {t.comingSoonNote}
                    </p>
                  </div>
                </div>
              )}

              {/* Release Notes Placeholder */}
              <div className="rounded-2xl border border-line bg-soft/20 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <FileText className="h-3.5 w-3.5 text-accent" />
                  <span>{t.releaseNotesTitle}</span>
                </div>
                <p className="text-xs text-mute leading-relaxed">{t.releaseNotesPlaceholder}</p>
              </div>
            </div>

            {/* iOS Card (Android only note) */}
            <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-soft text-mute">
                    <Smartphone className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-serif font-medium text-ink">Apple iOS</h2>
                    <span className="text-xs text-mute">Android only</span>
                  </div>
                </div>
                <span className="text-[10px] font-bold bg-soft text-faint px-2 py-0.5 rounded-full">
                  ANDROID ONLY
                </span>
              </div>

              <div className="rounded-2xl border border-line bg-soft/30 p-8 text-center space-y-3">
                <ShieldCheck className="mx-auto h-12 w-12 text-mute/50" />
                <h3 className="text-sm font-medium text-ink">{t.iosOnlyNote}</h3>
                <p className="text-xs text-mute leading-relaxed">
                  Float Web works in Safari on iPhone and iPad while the native Android app is in beta.
                </p>
              </div>

              <Link
                href="/home"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-soft/50 px-4 py-3 text-xs font-semibold text-ink hover:bg-soft transition-all"
              >
                <span>Use Responsive Web App</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
