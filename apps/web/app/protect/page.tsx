"use client";

import { useState, useEffect } from "react";
import {
  ShieldAlert,
  AlertTriangle,
  PhoneCall,
  CheckCircle2,
  Clock,
  Search,
  PlusCircle,
  ExternalLink,
  LifeBuoy,
  Copy,
  Mail,
  Download,
  FileText,
  Eye,
  EyeOff,
  Check,
  Link2,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { getApiClient } from "@/lib/api";
import { formatINR } from "@/lib/i18n";
import type {
  RecoveryCaseResponse,
  RecoveryDraftResponse,
  RecoveryReminderItem,
  ScamCheckResponse,
  UpiLinkCheckResponse,
  VerifiedContact,
} from "@float/api-client";

export default function ProtectPage() {
  const [activeTab, setActiveTab] = useState<"check" | "checklist" | "recovery" | "contacts">("check");

  // Scam Checker state
  const [messageText, setMessageText] = useState("");
  const [checking, setChecking] = useState(false);
  const [scamResult, setScamResult] = useState<ScamCheckResponse | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  // UPI / Link / QR Checker state
  const [upiInput, setUpiInput] = useState("");
  const [checkingUpi, setCheckingUpi] = useState(false);
  const [upiResult, setUpiResult] = useState<UpiLinkCheckResponse | null>(null);
  const [upiError, setUpiError] = useState<string | null>(null);

  // Guided 1930 Summary Draft state
  const [isOffline, setIsOffline] = useState(false);
  const [unsureAmount, setUnsureAmount] = useState(false);
  const [txRows, setTxRows] = useState<{ amount: string; utr: string; time: string }[]>([
    { amount: "", utr: "", time: "" },
  ]);
  const [bankName1930, setBankName1930] = useState("");
  const [draftCopied, setDraftCopied] = useState(false);

  // Recovery Cases & Report Pack state
  const [cases, setCases] = useState<RecoveryCaseResponse[]>([]);
  const [reminders, setReminders] = useState<RecoveryReminderItem[]>([]);
  const [loadingCases, setLoadingCases] = useState(false);
  const [casesLoadError, setCasesLoadError] = useState<string | null>(null);
  const [showNewCaseForm, setShowNewCaseForm] = useState(false);
  const [newScamType, setNewScamType] = useState("upi_fraud");
  const [newAmount, setNewAmount] = useState("");
  const [newIncidentDate, setNewIncidentDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [newChannel, setNewChannel] = useState("UPI");
  const [newBankName, setNewBankName] = useState("");
  const [newTxnRef, setNewTxnRef] = useState("");
  const [newBeneficiary, setNewBeneficiary] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [newRemindersEnabled, setNewRemindersEnabled] = useState(true);
  const [newSummary, setNewSummary] = useState("");
  const [caseError, setCaseError] = useState<string | null>(null);
  const [submittingCase, setSubmittingCase] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [updatingCase, setUpdatingCase] = useState(false);
  const [ackNcrp, setAckNcrp] = useState("");
  const [ackBankRef, setAckBankRef] = useState("");
  const [ackFir, setAckFir] = useState("");
  const [draftLang, setDraftLang] = useState<"en" | "ml" | "manglish">("en");
  const [draftAccMask, setDraftAccMask] = useState("");
  const [activeDraft, setActiveDraft] = useState<RecoveryDraftResponse | null>(null);
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);

  // Contacts state
  const [contacts, setContacts] = useState<VerifiedContact[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingContacts, setLoadingContacts] = useState(false);

  const api = getApiClient();

  async function handleCheckScam(e: React.FormEvent) {
    e.preventDefault();
    if (!messageText.trim()) return;

    setChecking(true);
    setCheckError(null);
    try {
      const res = await api.protect.checkScam(messageText);
      setScamResult(res);
    } catch (err: any) {
      setCheckError(err.message || "Failed to analyze message");
    } finally {
      setChecking(false);
    }
  }

  async function handleCheckUpiLink(e: React.FormEvent) {
    e.preventDefault();
    if (!upiInput.trim()) return;
    setCheckingUpi(true);
    setUpiError(null);
    try {
      const res = await api.protect.checkUpiLink(upiInput);
      setUpiResult(res);
    } catch (err: any) {
      setUpiError(err?.message || "Failed to inspect UPI ID or link");
    } finally {
      setCheckingUpi(false);
    }
  }

  function build1930SummaryDraft(): string {
    const txLines = txRows.map((row, idx) => {
      const amt = unsureAmount ? "Amount unsure (check statement)" : `INR ${row.amount || "N/A"}`;
      return `Tx ${idx + 1}: ${amt} | UTR/RRN: ${row.utr || "Pending"} | Time: ${row.time || "Approx"}`;
    });
    return [
      "1930 / CYBERCRIME.GOV.IN INCIDENT SUMMARY (FOR MANUAL REPORTING ONLY)",
      `Bank / App: ${bankName1930 || "Not specified"}`,
      ...txLines,
      "Action requested: Immediate inter-bank lien / freeze under Golden Hour 1930 protocol.",
    ].join("\n");
  }

  async function copy1930Draft() {
    const draft = build1930SummaryDraft();
    try {
      await navigator.clipboard.writeText(draft);
      setDraftCopied(true);
      setTimeout(() => setDraftCopied(false), 2500);
    } catch {
      setDraftCopied(false);
    }
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsOffline(!navigator.onLine);
      const onOff = () => setIsOffline(true);
      const onOn = () => setIsOffline(false);
      window.addEventListener("offline", onOff);
      window.addEventListener("online", onOn);
      return () => {
        window.removeEventListener("offline", onOff);
        window.removeEventListener("online", onOn);
      };
    }
  }, []);

  async function loadRecoveryCases() {
    setLoadingCases(true);
    setCasesLoadError(null);
    try {
      const [res, rems] = await Promise.all([
        api.protect.getRecoveryCases(),
        api.protect.listRecoveryReminders().catch(() => [] as RecoveryReminderItem[]),
      ]);
      setCases(res);
      setReminders(rems);
      if (res.length > 0 && !selectedCaseId) {
        selectCaseForDetail(res[0]);
      }
    } catch (err: any) {
      setCasesLoadError(err?.message || "Could not load recovery cases. Check your connection and retry.");
    } finally {
      setLoadingCases(false);
    }
  }

  function selectCaseForDetail(c: RecoveryCaseResponse) {
    setSelectedCaseId(c.id);
    setAckNcrp(c.ncrp_ack_number || "");
    setAckBankRef(c.bank_complaint_ref || "");
    setAckFir(c.fir_number || "");
    setActiveDraft(null);
  }

  async function handleCreateCase(e: React.FormEvent) {
    e.preventDefault();
    if (submittingCase) return;
    setCaseError(null);
    setSubmittingCase(true);
    try {
      const created = await api.protect.createRecoveryCase({
        scam_type: newScamType,
        amount_lost: newAmount ? parseFloat(newAmount) : 0,
        incident_date: newIncidentDate ? new Date(newIncidentDate).toISOString() : undefined,
        channel: newChannel,
        bank_name: newBankName.trim() || undefined,
        transaction_reference: newTxnRef.trim() || undefined,
        beneficiary_vpa_or_account: newBeneficiary.trim() || undefined,
        notes: newNotes.trim() || undefined,
        reminders_enabled: newRemindersEnabled,
        incident_summary: newSummary,
      });
      setCases([created, ...cases]);
      selectCaseForDetail(created);
      setShowNewCaseForm(false);
      setNewAmount("");
      setNewBankName("");
      setNewTxnRef("");
      setNewBeneficiary("");
      setNewNotes("");
      setNewSummary("");
    } catch (err: any) {
      setCaseError(err.message || "Failed to report recovery case");
    } finally {
      setSubmittingCase(false);
    }
  }

  async function handleToggleStep(c: RecoveryCaseResponse, stepId: string, currentlyCompleted: boolean) {
    if (updatingCase) return;
    setUpdatingCase(true);
    try {
      const updated = await api.protect.updateRecoveryCase(
        c.id,
        currentlyCompleted ? { uncomplete_step: stepId } : { completed_step: stepId }
      );
      setCases((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err: any) {
      setCaseError(err?.message || "Failed to update step");
    } finally {
      setUpdatingCase(false);
    }
  }

  async function handleSaveRefsAndReminders(c: RecoveryCaseResponse, nextRemindersEnabled?: boolean) {
    if (updatingCase) return;
    setUpdatingCase(true);
    try {
      const updated = await api.protect.updateRecoveryCase(c.id, {
        ncrp_ack_number: ackNcrp,
        bank_complaint_ref: ackBankRef,
        fir_number: ackFir,
        reminders_enabled: nextRemindersEnabled,
      });
      setCases((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err: any) {
      setCaseError(err?.message || "Failed to save case references");
    } finally {
      setUpdatingCase(false);
    }
  }

  async function handleGenerateDraft(
    c: RecoveryCaseResponse,
    kind: "bank_email" | "portal_sheet" | "police_letter" | "beneficiary_freeze"
  ) {
    if (generatingDraft) return;
    setGeneratingDraft(true);
    setCaseError(null);
    try {
      const draft = await api.protect.generateRecoveryDraft(c.id, {
        draft_kind: kind,
        language: draftLang,
        account_number_mask: draftAccMask.trim() || undefined,
      });
      setActiveDraft(draft);
    } catch (err: any) {
      setCaseError(err?.message || "Failed to generate draft");
    } finally {
      setGeneratingDraft(false);
    }
  }

  async function handleCopyDraft() {
    if (!activeDraft) return;
    try {
      await navigator.clipboard.writeText(`${activeDraft.subject}\n\n${activeDraft.body}`);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch {
      setCaseError("Clipboard copy failed. Please select and copy the text manually.");
    }
  }

  function handleExportDraftText() {
    if (!activeDraft) return;
    const blob = new Blob([`${activeDraft.subject}\n\n${activeDraft.body}`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `float-${activeDraft.draft_kind}-${activeDraft.language}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportDraftPdf() {
    if (!activeDraft) return;
    window.print();
  }

  async function loadContacts(query: string = "") {
    setLoadingContacts(true);
    try {
      const res = query
        ? await api.protect.searchVerifiedContacts(query)
        : await api.protect.getVerifiedContacts();
      setContacts(res);
    } catch {
      // Fallback contacts if offline
      setContacts([
        {
          id: "1",
          institution_name: "National Cyber Crime Helpline",
          category: "regulator",
          official_phone: "1930",
          official_portal: "https://cybercrime.gov.in",
          helpline_type: "Emergency Financial Fraud Toll-Free",
          verified_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "2",
          institution_name: "State Bank of India (SBI)",
          category: "bank",
          official_phone: "1800111109",
          official_portal: "https://sbi.co.in",
          helpline_type: "Card & UPI Blocking Hotline",
          verified_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "3",
          institution_name: "Kerala Police Cyberdome",
          category: "police",
          official_phone: "0471-2722215",
          official_portal: "https://cyberdome.kerala.gov.in",
          helpline_type: "State Cyber Security Centre",
          verified_at: "2026-01-01T00:00:00Z",
        },
      ]);
    } finally {
      setLoadingContacts(false);
    }
  }

  useEffect(() => {
    if (activeTab === "recovery") loadRecoveryCases();
    if (activeTab === "contacts") loadContacts();
  }, [activeTab]);

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header with 1930 Emergency Banner */}
        <div>
          <span className="cnl-kicker text-xs font-semibold text-accent uppercase tracking-wider">
            Protect & Recover
          </span>
          <h1 className="text-3xl font-serif font-normal text-ink sm:text-4xl">
            Fraud Defense Center
          </h1>
          <p className="mt-1 text-xs text-mute">
            Detect suspicious communications, track recovery steps, and consult verified official contacts.
          </p>
        </div>

        {/* 1930 Emergency Fast Dial Callout */}
        <div className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-red-950/60 dark:bg-red-950/20">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
              <PhoneCall className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-red-950 dark:text-red-200">
                Lost money in a cyber fraud in the last 2 hours?
              </h4>
              <p className="text-xs text-red-800 dark:text-red-300">
                Call the National Cybercrime Reporting Portal helpline immediately for the &quot;Golden Hour&quot; freeze.
              </p>
            </div>
          </div>
          <a
            href="tel:1930"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 transition-colors"
          >
            <span>Dial 1930</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-line gap-2 overflow-x-auto">
          {[
            { id: "check", label: "Scam Checker" },
            { id: "checklist", label: "First-Hour Checklist" },
            { id: "recovery", label: "Recovery Cases" },
            { id: "contacts", label: "Verified Contacts" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`border-b-2 px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? "border-accent text-accent font-semibold"
                  : "border-transparent text-mute hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: Scam Checker */}
        {activeTab === "check" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm">
              <h2 className="text-base font-serif font-medium text-ink">Analyze a Message</h2>
              <p className="text-xs text-mute mt-0.5">
                Paste the suspicious SMS, WhatsApp notice, or job alert you received in English, Malayalam, or Manglish.
              </p>

              <form onSubmit={handleCheckScam} className="mt-4 space-y-3">
                <textarea
                  rows={4}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="e.g. Electricity bill unpaid. Power will be disconnected tonight at 9:30 PM. Call officer at 9876543210 or click http://bit.ly/kseb-pay"
                  className="w-full rounded-2xl border border-line bg-soft/40 p-4 text-xs text-ink placeholder-faint focus:border-accent focus:bg-card focus:outline-none focus:ring-1 focus:ring-accent"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <span className="text-[11px] text-mute py-1">Try example:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setMessageText(
                          "Dear customer, your electricity power will be disconnected tonight. Pay immediately via http://bit.ly/kseb-update"
                        )
                      }
                      className="rounded-lg border border-line bg-soft/60 px-2.5 py-1 text-[11px] text-mute hover:text-ink"
                    >
                      Power cut threat
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setMessageText(
                          "Earn 5000 INR daily liking YouTube videos. Click http://bit.ly/task-earn to claim reward immediately."
                        )
                      }
                      className="rounded-lg border border-line bg-soft/60 px-2.5 py-1 text-[11px] text-mute hover:text-ink"
                    >
                      Task scam
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={checking || !messageText.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-bg transition-all hover:opacity-90 disabled:opacity-50"
                  >
                    <span>{checking ? "Analyzing..." : "Analyze Message"}</span>
                  </button>
                </div>
              </form>

              {checkError && (
                <div className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
                  {checkError}
                </div>
              )}
            </div>

            {/* Analysis Result Display */}
            {scamResult && (
              <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-mute font-medium">Risk Assessment:</span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                        scamResult.analysis.risk_tier === "CRITICAL"
                          ? "bg-red-900 text-white"
                          : scamResult.analysis.risk_tier === "HIGH"
                          ? "bg-red-600 text-white"
                          : scamResult.analysis.risk_tier === "MEDIUM"
                          ? "bg-amber-500 text-white"
                          : "bg-emerald-600 text-white"
                      }`}
                    >
                      {scamResult.analysis.risk_tier} RISK
                    </span>
                  </div>
                  <span className="text-xs text-faint">Score: {scamResult.analysis.risk_score}/100</span>
                </div>

                {scamResult.analysis.summary && (
                  <p className="text-xs text-mute leading-relaxed">{scamResult.analysis.summary}</p>
                )}

                {/* Reasons / Detected Indicators */}
                {(() => {
                  const redFlags =
                    (scamResult.analysis.reasons ?? []).length > 0
                      ? (scamResult.analysis.reasons ?? [])
                      : (scamResult.analysis.detected_indicators ?? []).map(
                          (ind) => ind.explanation || ind.category
                        );
                  if (redFlags.length === 0) return null;
                  return (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-semibold text-ink uppercase tracking-wider">Identified Red Flags:</h4>
                      <ul className="space-y-1 text-xs text-mute">
                        {redFlags.map((r, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                            <span>{r}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}

                {/* Recommendations */}
                {(scamResult.analysis.recommendations ?? []).length > 0 && (
                  <div className="space-y-1.5 border-t border-line pt-3">
                    <h4 className="text-xs font-semibold text-ink uppercase tracking-wider">Recommended Actions:</h4>
                    <ul className="space-y-1 text-xs text-mute">
                      {(scamResult.analysis.recommendations ?? []).map((rec, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* UPI ID / Link / QR Checker */}
            <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Link2 className="h-5 w-5 text-accent" />
                <div>
                  <h2 className="text-base font-serif font-medium text-ink">Check UPI ID, Link or QR Text</h2>
                  <p className="text-xs text-mute">
                    Deterministic offline inspection for lookalike domains, shorteners, suspicious TLDs, and UPI collect traps. Never fetches links.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCheckUpiLink} className="space-y-3">
                <input
                  type="text"
                  value={upiInput}
                  onChange={(e) => setUpiInput(e.target.value)}
                  placeholder="Paste https://... link, upi://pay?pa=... QR text, or handle@bank"
                  data-testid="upi-link-input"
                  className="w-full rounded-2xl border border-line bg-soft/40 px-4 py-3 text-xs text-ink placeholder-faint focus:border-accent focus:bg-card focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={checkingUpi || !upiInput.trim()}
                  data-testid="upi-link-submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-bg hover:opacity-90 disabled:opacity-50"
                >
                  {checkingUpi ? "Inspecting..." : "Inspect UPI / Link"}
                </button>
              </form>

              {upiError && (
                <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
                  {upiError}
                </div>
              )}

              {upiResult && (
                <div className="rounded-2xl border border-line bg-soft/40 p-4 space-y-3" data-testid="upi-link-result">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-ink">
                      Risk: {upiResult.risk_level} ({upiResult.risk_score}/100)
                    </span>
                    <span className="text-[11px] text-mute">{upiResult.disclaimer}</span>
                  </div>
                  <ul className="space-y-1 text-xs text-mute list-disc pl-4">
                    {upiResult.reasons.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                  <ul className="space-y-1 text-xs text-ink list-disc pl-4">
                    {upiResult.next_steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: First-Hour Checklist (Static & Offline First) */}
        {activeTab === "checklist" && (
          <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <Clock className="h-6 w-6 text-accent shrink-0" />
              <div>
                <h2 className="text-lg font-serif font-medium text-ink">
                  First-Hour Emergency Checklist (Golden Hour)
                </h2>
                <p className="text-xs text-mute">
                  Follow these steps immediately if you have transferred money or shared OTP with a fraudster.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {[
                {
                  step: 1,
                  priority: "CRITICAL",
                  title: "Call National Helpline 1930",
                  desc: "Within 2 hours of the fraudulent transaction, call 1930. The Citizen Financial Cyber Fraud Reporting System can flag and freeze funds across beneficiary accounts before withdrawal.",
                },
                {
                  step: 2,
                  priority: "CRITICAL",
                  title: "Freeze Banking & UPI Access",
                  desc: "Immediately open your bank app or call your bank helpline to lock your debit card, credit card, and deregister UPI handle to prevent subsequent debits.",
                },
                {
                  step: 3,
                  priority: "HIGH",
                  title: "Preserve Evidence & UTR Numbers",
                  desc: "Save transaction SMS, UTR (Unique Transaction Reference) number, sender phone numbers, UPI IDs, and take screenshots of fake portals or WhatsApp chats.",
                },
                {
                  step: 4,
                  priority: "HIGH",
                  title: "File Formal Complaint on cybercrime.gov.in",
                  desc: "Submit a comprehensive incident complaint on the official Ministry of Home Affairs portal to generate a police acknowledgement number for your bank.",
                },
                {
                  step: 5,
                  priority: "MEDIUM",
                  title: "Submit Written Notice to Home Branch",
                  desc: "Per RBI Zero Liability circular, report unauthorized electronic transactions in writing to your home branch within 3 days for maximum zero-liability protection.",
                },
              ].map((item) => (
                <div key={item.step} className="rounded-2xl border border-line bg-soft/30 p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-ink">Step {item.step}: {item.title}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${item.priority === "CRITICAL" ? "bg-red-600 text-white" : item.priority === "HIGH" ? "bg-amber-600 text-white" : "bg-soft text-mute"}`}>
                      {item.priority}
                    </span>
                  </div>
                  <p className="text-xs text-mute leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>

            {isOffline && (
              <div data-testid="protect-offline-banner" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                Offline mode: You can still prepare your 1930 summary draft below and call 1930 directly.
              </div>
            )}

            <div className="rounded-2xl border border-line bg-soft/40 p-4 space-y-3" data-testid="guided-1930-builder">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                  Copyable 1930 Summary Draft (No Auto-Submission)
                </h3>
                <label className="inline-flex items-center gap-1.5 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={unsureAmount}
                    onChange={(e) => setUnsureAmount(e.target.checked)}
                    data-testid="unsure-amount-checkbox"
                  />
                  <span>Unsure of exact amount</span>
                </label>
              </div>

              <input
                type="text"
                value={bankName1930}
                onChange={(e) => setBankName1930(e.target.value)}
                placeholder="Your Bank / UPI App (e.g. SBI, HDFC, GPay)"
                className="w-full rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink"
              />

              <div className="space-y-2">
                {txRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="number"
                      disabled={unsureAmount}
                      value={row.amount}
                      onChange={(e) => {
                        const copy = [...txRows];
                        copy[idx].amount = e.target.value;
                        setTxRows(copy);
                      }}
                      placeholder={unsureAmount ? "Amount unsure" : "Amount (INR)"}
                      className="rounded-lg border border-line bg-card px-3 py-1.5 text-xs text-ink disabled:opacity-50"
                    />
                    <input
                      type="text"
                      value={row.utr}
                      onChange={(e) => {
                        const copy = [...txRows];
                        copy[idx].utr = e.target.value;
                        setTxRows(copy);
                      }}
                      placeholder="UTR / Reference ID"
                      className="rounded-lg border border-line bg-card px-3 py-1.5 text-xs text-ink"
                    />
                    <input
                      type="text"
                      value={row.time}
                      onChange={(e) => {
                        const copy = [...txRows];
                        copy[idx].time = e.target.value;
                        setTxRows(copy);
                      }}
                      placeholder="Time (e.g. 14:35 IST)"
                      className="rounded-lg border border-line bg-card px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTxRows([...txRows, { amount: "", utr: "", time: "" }])}
                  data-testid="add-1930-tx-btn"
                  className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink hover:bg-card"
                >
                  + Add transaction
                </button>
                <button
                  type="button"
                  onClick={copy1930Draft}
                  data-testid="copy-1930-draft-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  {draftCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{draftCopied ? "Copied!" : "Copy 1930 Summary Draft"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Recovery Cases & Report Pack */}
        {activeTab === "recovery" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-serif font-medium text-ink">Recovery Report Pack</h2>
                <p className="text-xs text-mute">
                  Float prepares checklists and drafts only — you send reports yourself via 1930, cybercrime.gov.in, or your email app.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHideAmounts((v) => !v)}
                  aria-label={hideAmounts ? "Show amounts" : "Hide amounts"}
                  className="inline-flex items-center gap-1 rounded-xl border border-line bg-card px-3 py-2 text-xs text-mute hover:text-ink"
                >
                  {hideAmounts ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>{hideAmounts ? "Show ₹" : "Mask ₹"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewCaseForm(!showNewCaseForm)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-bg hover:opacity-90 transition-all"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>Report Incident</span>
                </button>
              </div>
            </div>

            {reminders.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20 p-4 space-y-2">
                <h3 className="text-xs font-semibold text-ink uppercase tracking-wider">Follow-Up Reminders</h3>
                {reminders.slice(0, 3).map((rem) => (
                  <div key={rem.id} className="flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-ink">{rem.title}:</span>{" "}
                      <span className="text-mute">{rem.body}</span>
                    </div>
                    {!rem.is_read && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.protect.markRecoveryReminderRead(rem.id);
                          setReminders((prev) => prev.map((r) => (r.id === rem.id ? { ...r, is_read: true } : r)));
                        }}
                        className="shrink-0 rounded-lg border border-line bg-card px-2.5 py-1 text-[11px] font-medium text-ink"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* New Case Form */}
            {showNewCaseForm && (
              <form onSubmit={handleCreateCase} className="rounded-2xl border border-line bg-card p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink">Log Incident Details</h3>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] font-semibold text-mute uppercase">Incident Type</label>
                    <select
                      value={newScamType}
                      onChange={(e) => setNewScamType(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                    >
                      <option value="upi_fraud">UPI Fraud</option>
                      <option value="phishing">Phishing / Fake Link</option>
                      <option value="card_fraud">Card Fraud</option>
                      <option value="loan_app">Loan App Harassment</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-mute uppercase">Amount Lost (INR)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={newAmount}
                      onChange={(e) => setNewAmount(e.target.value)}
                      placeholder="e.g. 25000"
                      className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-mute uppercase">Date &amp; Time</label>
                    <input
                      type="datetime-local"
                      value={newIncidentDate}
                      onChange={(e) => setNewIncidentDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-mute uppercase">Channel</label>
                    <select
                      value={newChannel}
                      onChange={(e) => setNewChannel(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                    >
                      <option value="UPI">UPI</option>
                      <option value="Card">Debit / Credit Card</option>
                      <option value="NetBanking">NetBanking</option>
                      <option value="SMS">SMS / WhatsApp Link</option>
                      <option value="Loan App">Loan App</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-mute uppercase">Bank Name</label>
                    <input
                      type="text"
                      value={newBankName}
                      onChange={(e) => setNewBankName(e.target.value)}
                      placeholder="e.g. HDFC Bank, SBI, Federal Bank"
                      className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-mute uppercase">Transaction ID / UTR</label>
                    <input
                      type="text"
                      value={newTxnRef}
                      onChange={(e) => setNewTxnRef(e.target.value)}
                      placeholder="UTR or Ref No."
                      className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-semibold text-mute uppercase">Beneficiary VPA or Account</label>
                    <input
                      type="text"
                      value={newBeneficiary}
                      onChange={(e) => setNewBeneficiary(e.target.value)}
                      placeholder="Suspect VPA or masked A/C"
                      className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-mute uppercase">Notes (optional)</label>
                    <input
                      type="text"
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder="Additional context..."
                      className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-mute uppercase">Incident Summary</label>
                  <textarea
                    rows={2}
                    required
                    value={newSummary}
                    onChange={(e) => setNewSummary(e.target.value)}
                    placeholder="Brief description of what happened..."
                    className="mt-1 w-full rounded-lg border border-line bg-soft px-3 py-2 text-xs text-ink"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-mute">
                  <input
                    type="checkbox"
                    checked={newRemindersEnabled}
                    onChange={(e) => setNewRemindersEnabled(e.target.checked)}
                  />
                  <span>Schedule follow-up reminders (24h, 3d, 7d)</span>
                </label>

                {caseError && <p className="text-xs text-red-600">{caseError}</p>}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowNewCaseForm(false)}
                    className="rounded-lg border border-line px-3 py-1.5 text-xs text-mute hover:text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingCase}
                    className="rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent/90 disabled:opacity-50"
                  >
                    {submittingCase ? "Saving..." : "Save Case"}
                  </button>
                </div>
              </form>
            )}

            {casesLoadError && (
              <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 flex items-center justify-between text-xs text-red-700">
                <span>{casesLoadError}</span>
                <button
                  type="button"
                  onClick={loadRecoveryCases}
                  className="rounded-lg border border-red-300 bg-card px-3 py-1 font-medium text-ink"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Cases List + Detail View */}
            {loadingCases ? (
              <div className="space-y-3" aria-busy="true">
                <div className="h-24 rounded-2xl bg-soft/60 animate-pulse" />
                <div className="h-24 rounded-2xl bg-soft/60 animate-pulse" />
              </div>
            ) : cases.length === 0 ? (
              <div className="rounded-2xl border border-line bg-card p-8 text-center">
                <LifeBuoy className="mx-auto h-8 w-8 text-mute/50 mb-2" />
                <p className="text-xs text-mute">No recovery cases reported yet.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-5">
                  {cases.map((c) => {
                    const isSelected = c.id === selectedCaseId;
                    const doneCount = c.progress?.completed ?? 0;
                    const totalCount = c.progress?.total ?? c.checklist?.length ?? 5;
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => selectCaseForDetail(c)}
                        className={`w-full text-left rounded-2xl border p-4 space-y-2 transition-colors ${
                          isSelected ? "border-accent bg-soft/40" : "border-line bg-card hover:bg-soft/20"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-ink capitalize">
                            {c.scam_type.replace(/_/g, " ")}
                          </span>
                          <span className="rounded-full bg-soft px-2.5 py-0.5 text-[11px] font-medium capitalize text-mute">
                            {c.status.replace(/_/g, " ")} ({doneCount}/{totalCount})
                          </span>
                        </div>
                        <div className="text-xs text-ink font-medium">
                          {c.next_step ? `Next: ${c.next_step.title}` : "All recovery steps completed"}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-mute">
                          <span>{formatINR(c.amount_lost ?? 0, { hideAmount: hideAmounts })}</span>
                          <span>{c.bank_name || c.channel || "UPI"}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const selected = cases.find((c) => c.id === selectedCaseId) ?? cases[0];
                  if (!selected) return null;
                  return (
                    <div className="rounded-2xl border border-line bg-card p-5 space-y-5 lg:col-span-7">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                        <div>
                          <h3 className="text-base font-serif font-medium text-ink capitalize">
                            {selected.scam_type.replace(/_/g, " ")} —{" "}
                            {formatINR(selected.amount_lost ?? 0, { hideAmount: hideAmounts })}
                          </h3>
                          <p className="text-xs text-mute">
                            {selected.next_step
                              ? `Next Step: ${selected.next_step.title}`
                              : "All steps completed"}
                          </p>
                        </div>
                        <a
                          href="https://cybercrime.gov.in"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border border-line bg-soft px-3 py-1.5 text-xs font-medium text-ink hover:bg-soft/80"
                        >
                          <span>cybercrime.gov.in</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      {/* 5-step Checklist */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-mute">
                          Recovery Checklist
                        </h4>
                        {(selected.checklist ?? []).map((step) => {
                          const done = step.status === "completed";
                          return (
                            <label
                              key={step.step}
                              className="flex items-start gap-2.5 rounded-xl border border-line bg-soft/20 p-3 text-xs cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={done}
                                disabled={updatingCase}
                                onChange={() => handleToggleStep(selected, step.step, done)}
                                className="mt-0.5"
                              />
                              <div className="flex-1">
                                <div className={done ? "line-through text-mute" : "font-medium text-ink"}>
                                  {step.title}
                                </div>
                                {step.completed_at && (
                                  <div className="text-[10px] text-faint">
                                    Completed {new Date(step.completed_at).toLocaleString()}
                                  </div>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>

                      {/* Reference Numbers & Reminders Toggle */}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-mute">NCRP Ack No.</label>
                          <input
                            type="text"
                            value={ackNcrp}
                            onChange={(e) => setAckNcrp(e.target.value)}
                            placeholder="Ack number"
                            className="mt-1 w-full rounded-lg border border-line bg-soft px-2.5 py-1.5 text-xs text-ink"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-mute">Bank Complaint Ref</label>
                          <input
                            type="text"
                            value={ackBankRef}
                            onChange={(e) => setAckBankRef(e.target.value)}
                            placeholder="Bank ticket/ref"
                            className="mt-1 w-full rounded-lg border border-line bg-soft px-2.5 py-1.5 text-xs text-ink"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-mute">FIR Number</label>
                          <input
                            type="text"
                            value={ackFir}
                            onChange={(e) => setAckFir(e.target.value)}
                            placeholder="FIR ref (if filed)"
                            className="mt-1 w-full rounded-lg border border-line bg-soft px-2.5 py-1.5 text-xs text-ink"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-mute">
                          <input
                            type="checkbox"
                            checked={selected.reminders_enabled ?? true}
                            onChange={(e) => handleSaveRefsAndReminders(selected, e.target.checked)}
                          />
                          <span>Follow-up reminders (24h, 3d, 7d)</span>
                        </label>
                        <button
                          type="button"
                          disabled={updatingCase}
                          onClick={() => handleSaveRefsAndReminders(selected)}
                          className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-bg disabled:opacity-50"
                        >
                          Save References
                        </button>
                      </div>

                      {/* Deterministic Report Drafts */}
                      <div className="space-y-3 border-t border-line pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-mute">
                            Prepare Drafts (You Send Yourself)
                          </h4>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={draftAccMask}
                              onChange={(e) => setDraftAccMask(e.target.value)}
                              placeholder="A/C mask (e.g. XXXX1234)"
                              className="rounded-lg border border-line bg-soft px-2.5 py-1 text-xs text-ink w-36"
                            />
                            <select
                              value={draftLang}
                              onChange={(e) => setDraftLang(e.target.value as "en" | "ml" | "manglish")}
                              aria-label="Draft language"
                              className="rounded-lg border border-line bg-soft px-2.5 py-1 text-xs text-ink"
                            >
                              <option value="en">English</option>
                              <option value="ml">Malayalam (needsReview)</option>
                              <option value="manglish">Manglish (needsReview)</option>
                            </select>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(
                            [
                              ["bank_email", "Bank Complaint Email"],
                              ["portal_sheet", "Portal Details Sheet"],
                              ["police_letter", "Police Letter"],
                              ["beneficiary_freeze", "Beneficiary Freeze"],
                            ] as const
                          ).map(([kind, label]) => (
                            <button
                              key={kind}
                              type="button"
                              disabled={generatingDraft}
                              onClick={() => handleGenerateDraft(selected, kind)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-soft px-3 py-1.5 text-xs font-medium text-ink hover:bg-soft/80 disabled:opacity-50"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>

                        {activeDraft && (
                          <div className="rounded-xl border border-line bg-soft/30 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-ink">{activeDraft.subject}</span>
                              {activeDraft.needs_review && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  needsReview
                                </span>
                              )}
                            </div>
                            {activeDraft.missing_fields.length > 0 && (
                              <p className="text-[11px] text-amber-700">
                                Missing fields flagged (fill before sending): {activeDraft.missing_fields.join(", ")}
                              </p>
                            )}
                            <pre className="whitespace-pre-wrap text-xs text-mute font-sans bg-card rounded-lg border border-line p-3 max-h-60 overflow-y-auto">
                              {activeDraft.body}
                            </pre>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={handleCopyDraft}
                                className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink"
                              >
                                <Copy className="h-3.5 w-3.5" />
                                <span>{copySuccess ? "Copied" : "Copy"}</span>
                              </button>
                              <a
                                href={activeDraft.mailto_url}
                                className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
                              >
                                <Mail className="h-3.5 w-3.5" />
                                <span>Send from my email app</span>
                              </a>
                              <button
                                type="button"
                                onClick={handleExportDraftText}
                                className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Export .txt</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleExportDraftPdf}
                                className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                <span>Print / PDF</span>
                              </button>
                            </div>
                            {activeDraft.mailto_truncated && (
                              <p className="text-[11px] text-amber-700">
                                Draft exceeds mailto length; use Copy or Export .txt to paste the full text into your email.
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Evidence Checklist (never uploaded) */}
                      <div className="rounded-xl border border-line bg-soft/20 p-3 text-xs space-y-1">
                        <div className="font-semibold text-ink">Evidence Checklist (Keep these safe — nothing is uploaded)</div>
                        <ul className="list-disc pl-4 text-mute space-y-0.5">
                          <li>Screenshots of chat, phishing link, or fake app</li>
                          <li>Bank / UPI transaction SMS &amp; UTR reference</li>
                          <li>Call logs &amp; suspect phone numbers</li>
                        </ul>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* UPI ID / Link / QR Checker */}
            <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Link2 className="h-5 w-5 text-accent" />
                <div>
                  <h2 className="text-base font-serif font-medium text-ink">Check UPI ID, Link or QR Text</h2>
                  <p className="text-xs text-mute">
                    Deterministic offline inspection for lookalike domains, shorteners, suspicious TLDs, and UPI collect traps. Never fetches links.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCheckUpiLink} className="space-y-3">
                <input
                  type="text"
                  value={upiInput}
                  onChange={(e) => setUpiInput(e.target.value)}
                  placeholder="Paste https://... link, upi://pay?pa=... QR text, or handle@bank"
                  data-testid="upi-link-input"
                  className="w-full rounded-2xl border border-line bg-soft/40 px-4 py-3 text-xs text-ink placeholder-faint focus:border-accent focus:bg-card focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={checkingUpi || !upiInput.trim()}
                  data-testid="upi-link-submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-bg hover:opacity-90 disabled:opacity-50"
                >
                  {checkingUpi ? "Inspecting..." : "Inspect UPI / Link"}
                </button>
              </form>

              {upiError && (
                <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
                  {upiError}
                </div>
              )}

              {upiResult && (
                <div className="rounded-2xl border border-line bg-soft/40 p-4 space-y-3" data-testid="upi-link-result">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-ink">
                      Risk: {upiResult.risk_level} ({upiResult.risk_score}/100)
                    </span>
                    <span className="text-[11px] text-mute">{upiResult.disclaimer}</span>
                  </div>
                  <ul className="space-y-1 text-xs text-mute list-disc pl-4">
                    {upiResult.reasons.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                  <ul className="space-y-1 text-xs text-ink list-disc pl-4">
                    {upiResult.next_steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: Verified Contacts */}
        {activeTab === "contacts" && (
          <div className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-serif font-medium text-ink">Verified Helplines</h2>
                <p className="text-xs text-mute">Official verified customer support and cyber cell numbers.</p>
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-mute" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    loadContacts(e.target.value);
                  }}
                  placeholder="Search bank or helpline..."
                  className="rounded-lg border border-line bg-soft pl-8 pr-3 py-1.5 text-xs text-ink placeholder-faint focus:outline-none"
                />
              </div>
            </div>

            {loadingContacts ? (
              <p className="text-xs text-mute py-8 text-center">Loading contacts...</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {contacts.map((contact) => (
                  <div key={contact.id} className="rounded-2xl border border-line bg-card p-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-ink">{contact.institution_name}</h4>
                      <span className="text-[10px] uppercase font-semibold text-accent">{contact.category}</span>
                    </div>
                    <p className="text-[11px] text-mute">{contact.helpline_type}</p>
                    <div className="pt-2 flex items-center justify-between">
                      <a
                        href={`tel:${contact.official_phone}`}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                      >
                        <PhoneCall className="h-3 w-3" />
                        <span>{contact.official_phone}</span>
                      </a>
                      {contact.official_portal && (
                        <a
                          href={contact.official_portal}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-mute hover:text-ink inline-flex items-center gap-1"
                        >
                          <span>Portal</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* UPI ID / Link / QR Checker */}
            <div className="rounded-3xl border border-line bg-card p-6 sm:p-8 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Link2 className="h-5 w-5 text-accent" />
                <div>
                  <h2 className="text-base font-serif font-medium text-ink">Check UPI ID, Link or QR Text</h2>
                  <p className="text-xs text-mute">
                    Deterministic offline inspection for lookalike domains, shorteners, suspicious TLDs, and UPI collect traps. Never fetches links.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCheckUpiLink} className="space-y-3">
                <input
                  type="text"
                  value={upiInput}
                  onChange={(e) => setUpiInput(e.target.value)}
                  placeholder="Paste https://... link, upi://pay?pa=... QR text, or handle@bank"
                  data-testid="upi-link-input"
                  className="w-full rounded-2xl border border-line bg-soft/40 px-4 py-3 text-xs text-ink placeholder-faint focus:border-accent focus:bg-card focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={checkingUpi || !upiInput.trim()}
                  data-testid="upi-link-submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-bg hover:opacity-90 disabled:opacity-50"
                >
                  {checkingUpi ? "Inspecting..." : "Inspect UPI / Link"}
                </button>
              </form>

              {upiError && (
                <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
                  {upiError}
                </div>
              )}

              {upiResult && (
                <div className="rounded-2xl border border-line bg-soft/40 p-4 space-y-3" data-testid="upi-link-result">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-ink">
                      Risk: {upiResult.risk_level} ({upiResult.risk_score}/100)
                    </span>
                    <span className="text-[11px] text-mute">{upiResult.disclaimer}</span>
                  </div>
                  <ul className="space-y-1 text-xs text-mute list-disc pl-4">
                    {upiResult.reasons.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                  <ul className="space-y-1 text-xs text-ink list-disc pl-4">
                    {upiResult.next_steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
