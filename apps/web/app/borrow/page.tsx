"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  Info,
  ArrowRight,
  TrendingUp,
  FileText,
  ShieldCheck,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { getApiClient } from "@/lib/api";
import type {
  BorrowAssessResponse,
  EmiAffordabilityResponse,
  ImprovementPlanResponse,
} from "@float/api-client";
import { formatINR } from "@/lib/i18n";

export default function BorrowPage() {
  const [assessment, setAssessment] = useState<BorrowAssessResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorStatus, setErrorStatus] = useState<"unavailable" | "insufficient_data" | "generic" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // EMI affordability state
  const [principalInr, setPrincipalInr] = useState("500000");
  const [ratePct, setRatePct] = useState("10.5");
  const [tenureMonths, setTenureMonths] = useState("36");
  const [monthlyIncomeInr, setMonthlyIncomeInr] = useState("75000");
  const [includeRecurring, setIncludeRecurring] = useState(true);
  const [emiRes, setEmiRes] = useState<EmiAffordabilityResponse | null>(null);
  const [emiError, setEmiError] = useState<string | null>(null);

  // Improvement plan (what-if) state
  const [whatIfEmiRed, setWhatIfEmiRed] = useState("3000");
  const [whatIfSavings, setWhatIfSavings] = useState("5000");
  const [impRes, setImpRes] = useState<ImprovementPlanResponse | null>(null);
  const [impError, setImpError] = useState<string | null>(null);

  const api = getApiClient();

  async function handleAssess() {
    setLoading(true);
    setErrorStatus(null);
    setErrorMessage(null);

    try {
      const res = await api.borrow.assess();
      setAssessment(res);
    } catch (err: any) {
      if (err.status === 503 || err.code === "SERVICE_UNAVAILABLE") {
        setErrorStatus("unavailable");
        setErrorMessage("Borrow assessment service is currently undergoing routine maintenance. Please check back shortly.");
      } else if (err.status === 400 && err.message?.toLowerCase().includes("insufficient")) {
        setErrorStatus("insufficient_data");
        setErrorMessage("Insufficient transaction history. Please upload at least 30 days of bank statements.");
      } else {
        setErrorStatus("generic");
        setErrorMessage(err.message || "Could not complete assessment at this time.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleEmiCheck(e: React.FormEvent) {
    e.preventDefault();
    setEmiError(null);
    try {
      const res = await api.borrow.checkEmiAffordability({
        principal_paise: Math.round(Number(principalInr || 0) * 100),
        annual_rate_pct: Number(ratePct || 0),
        tenure_months: Number(tenureMonths || 12),
        monthly_income_paise: Math.round(Number(monthlyIncomeInr || 0) * 100),
        include_recurring_emis: includeRecurring,
      });
      setEmiRes(res);
    } catch (err: any) {
      setEmiError(err?.message || "Failed to calculate EMI affordability.");
    }
  }

  async function handleImprovementPlan(e: React.FormEvent) {
    e.preventDefault();
    setImpError(null);
    try {
      const res = await api.borrow.getImprovementPlan({
        what_if_emi_reduction_paise: Math.round(Number(whatIfEmiRed || 0) * 100),
        what_if_extra_monthly_savings_paise: Math.round(Number(whatIfSavings || 0) * 100),
      });
      setImpRes(res);
    } catch (err: any) {
      setImpError(err?.message || "Failed to load improvement plan.");
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <span className="cnl-kicker text-xs font-semibold text-accent uppercase tracking-wider">
            Borrow Readiness
          </span>
          <h1 className="text-3xl font-serif font-normal text-ink sm:text-4xl">
            Loan & Credit Readiness
          </h1>
          <p className="mt-1 text-xs text-mute">
            Objective evaluation of your cash-flow stability and borrowing capacity before you apply with banks.
          </p>
        </div>

        {/* Assessment Trigger Card */}
        <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-lg font-serif font-medium text-ink">Check Your Indicative Readiness</h2>
              <p className="text-xs text-mute max-w-xl">
                We analyze your recurring income consistency, expense-to-inflow ratio, and cash flow volatility without affecting your CIBIL score.
              </p>
            </div>
            <button
              onClick={handleAssess}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-5 py-3 text-xs font-semibold text-bg transition-all hover:opacity-90 disabled:opacity-50 shrink-0"
            >
              <CreditCard className="h-4 w-4" />
              <span>{loading ? "Evaluating Cash Flow..." : "Assess My Readiness"}</span>
            </button>
          </div>
        </div>

        {/* State: Loading Skeleton */}
        {loading && (
          <div data-testid="borrow-skeleton" className="rounded-3xl border border-line bg-card p-6 sm:p-8 animate-pulse space-y-4">
            <div className="h-6 w-1/3 bg-soft rounded" />
            <div className="h-16 w-full bg-soft rounded" />
            <div className="h-24 w-full bg-soft rounded" />
          </div>
        )}

        {/* State: Service Unavailable (503) */}
        {errorStatus === "unavailable" && (
          <div className="rounded-3xl border border-amber-200 bg-amber-50/50 p-6 sm:p-8 dark:border-amber-900/50 dark:bg-amber-950/20">
            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                  Assessment Model Temporarily Unavailable
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  {errorMessage}
                </p>
                <div className="pt-2">
                  <button
                    onClick={handleAssess}
                    className="rounded-lg border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-50 dark:border-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                  >
                    Try Again
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* State: Insufficient Data (400) */}
        {errorStatus === "insufficient_data" && (
          <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft text-mute">
                <FileText className="h-5 w-5" />
              </div>
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-ink">More Transaction History Needed</h3>
                <p className="text-xs text-mute leading-relaxed max-w-xl">
                  {errorMessage}
                </p>
                <Link
                  href="/home"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-bg hover:opacity-90 transition-all"
                >
                  <span>Upload Bank Statement</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* State: Generic Error */}
        {errorStatus === "generic" && (
          <div className="rounded-3xl border border-red-200 bg-red-50/50 p-6 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300">
            {errorMessage}
          </div>
        )}

        {/* Assessment Result */}
        {assessment && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-6">
                <div>
                  <span className="text-xs font-semibold text-mute uppercase tracking-wider">
                    Indicative Readiness Tier
                  </span>
                  <h3 className="text-2xl font-serif font-medium text-ink capitalize mt-1">
                    {assessment.readiness_band}
                  </h3>
                  {(assessment.mode || assessment.model_version) && (
                    <span className="mt-1 inline-block rounded-full border border-line bg-soft px-2.5 py-0.5 text-[10px] font-mono text-mute">
                      {assessment.mode || "rules"}
                      {assessment.model_version ? ` • ${assessment.model_version}` : ""}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <span className="text-[10px] text-faint uppercase font-bold tracking-wider">
                      Indicative Readiness
                    </span>
                    <div className="text-xl font-bold font-mono text-ink">
                      {Math.round(
                        (assessment.readiness_score ??
                          (typeof assessment.default_probability === "number"
                            ? Math.max(0, Math.min(1, 1 - assessment.default_probability))
                            : 0)) * 100
                      )}{" "}
                      / 100
                    </div>
                  </div>
                </div>
              </div>

              {/* Contributing Factors & Reasons */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-mute uppercase tracking-wider">
                  Positive Readiness Factors
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(assessment.positive_factors || []).map((factor, idx) => {
                    const isStr = typeof factor === "string";
                    const title = isStr ? factor : factor.label;
                    const desc = isStr ? null : factor.description;
                    return (
                      <div
                        key={isStr ? idx : factor.feature || idx}
                        className="flex items-start gap-2.5 rounded-xl border border-line bg-soft/30 p-3 text-xs text-ink"
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="font-medium text-ink">{title}</div>
                          {desc && <p className="text-[11px] text-mute leading-relaxed">{desc}</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {(assessment.negative_factors || []).length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-mute uppercase tracking-wider">
                    Areas to Strengthen
                  </h4>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {(assessment.negative_factors || []).map((factor, idx) => {
                      const isStr = typeof factor === "string";
                      const title = isStr ? factor : factor.label;
                      const desc = isStr ? null : factor.description;
                      return (
                        <div
                          key={isStr ? idx : factor.feature || idx}
                          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/20 p-3 text-xs text-ink"
                        >
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                          <div className="space-y-0.5">
                            <div className="font-medium text-ink">{title}</div>
                            {desc && <p className="text-[11px] text-mute leading-relaxed">{desc}</p>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(assessment.recommendations || []).length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-mute uppercase tracking-wider">
                    Recommended Next Steps
                  </h4>
                  <div className="space-y-2">
                    {(assessment.recommendations || []).map((rec, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-line bg-soft/20 p-3 text-xs text-ink space-y-0.5"
                      >
                        <div className="font-medium text-ink">{rec.title}</div>
                        <p className="text-[11px] text-mute leading-relaxed">{rec.action}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Statutory Indicative Disclaimer */}
              <div className="rounded-2xl border border-line bg-soft/40 p-4 text-xs text-mute space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <ShieldCheck className="h-4 w-4 text-accent" />
                  <span>Mandatory Statutory Notice</span>
                </div>
                <p className="text-[11px] leading-relaxed text-faint">
                  {assessment.legal_disclaimer}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* EMI Affordability Calculator */}
        <form onSubmit={handleEmiCheck} className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-accent" />
            <div>
              <h2 className="text-lg font-serif font-medium text-ink">EMI Affordability Check</h2>
              <p className="text-xs text-mute">
                Educational EMI-to-income check including active recurring EMIs. Not a lender rule or approval guarantee.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="text-xs text-mute space-y-1">
              <span>Amount (₹)</span>
              <input type="number" min="1" value={principalInr} onChange={(e) => setPrincipalInr(e.target.value)} className="w-full rounded-xl border border-line bg-soft px-3 py-2 text-xs text-ink" />
            </label>
            <label className="text-xs text-mute space-y-1">
              <span>Rate (% p.a.)</span>
              <input type="number" min="0" max="60" step="0.1" value={ratePct} onChange={(e) => setRatePct(e.target.value)} className="w-full rounded-xl border border-line bg-soft px-3 py-2 text-xs text-ink" />
            </label>
            <label className="text-xs text-mute space-y-1">
              <span>Tenure (months)</span>
              <input type="number" min="1" max="360" value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} className="w-full rounded-xl border border-line bg-soft px-3 py-2 text-xs text-ink" />
            </label>
            <label className="text-xs text-mute space-y-1">
              <span>Monthly income (₹)</span>
              <input type="number" min="1" value={monthlyIncomeInr} onChange={(e) => setMonthlyIncomeInr(e.target.value)} className="w-full rounded-xl border border-line bg-soft px-3 py-2 text-xs text-ink" />
            </label>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-ink">
            <input type="checkbox" checked={includeRecurring} onChange={(e) => setIncludeRecurring(e.target.checked)} />
            <span>Include existing EMIs from recurring commitments</span>
          </label>
          <div>
            <button type="submit" data-testid="emi-check-btn" className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-bg hover:opacity-90">
              Check EMI Affordability
            </button>
          </div>
          {emiError && <p className="text-xs text-red-600">{emiError}</p>}
          {emiRes && (
            <div className="rounded-2xl border border-line bg-soft/40 p-4 space-y-2 text-xs" data-testid="emi-result">
              <p className="font-semibold text-ink">
                New EMI: {formatINR(emiRes.new_emi_paise / 100)} · Total Interest: {formatINR(emiRes.total_interest_paise / 100, { compact: true })} · EMI/Income: {emiRes.emi_to_income_pct}% ({emiRes.affordability_band})
              </p>
              <p className="text-mute">{emiRes.band_explanation}</p>
              <p className="text-[11px] text-faint">{emiRes.disclaimer}</p>
            </div>
          )}
        </form>

        {/* Indicative Readiness Improvement Plan */}
        <form onSubmit={handleImprovementPlan} className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-4">
          <h2 className="text-lg font-serif font-medium text-ink">Indicative Readiness Improvement Plan (What-If)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs text-mute space-y-1">
              <span>What-if lower monthly EMI by (₹)</span>
              <input type="number" min="0" value={whatIfEmiRed} onChange={(e) => setWhatIfEmiRed(e.target.value)} className="w-full rounded-xl border border-line bg-soft px-3 py-2 text-xs text-ink" />
            </label>
            <label className="text-xs text-mute space-y-1">
              <span>What-if extra monthly savings (₹)</span>
              <input type="number" min="0" value={whatIfSavings} onChange={(e) => setWhatIfSavings(e.target.value)} className="w-full rounded-xl border border-line bg-soft px-3 py-2 text-xs text-ink" />
            </label>
          </div>
          <button type="submit" data-testid="improvement-plan-btn" className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:opacity-90">
            Simulate Improvement Plan
          </button>
          {impError && <p className="text-xs text-red-600">{impError}</p>}
          {impRes && (
            <div className="rounded-2xl border border-line bg-soft/40 p-4 space-y-3 text-xs" data-testid="improvement-result">
              <p className="font-semibold text-ink">{impRes.what_if.summary}</p>
              <ul className="space-y-1.5 list-disc pl-4 text-mute">
                {impRes.steps.map((s) => (
                  <li key={s.reason_key}>
                    <span className="font-semibold text-ink">{s.title}:</span> {s.action}
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-faint">{impRes.disclaimer}</p>
            </div>
          )}
        </form>
      </div>
    </AppShell>
  );
}
