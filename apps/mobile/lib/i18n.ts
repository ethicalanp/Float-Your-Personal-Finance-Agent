export type Language = "en" | "ml" | "manglish";

export const I18N_META: Record<Language, { needsReview: boolean; verified: boolean }> = {
  en: { needsReview: false, verified: true },
  ml: { needsReview: true, verified: false },
  manglish: { needsReview: true, verified: false },
};

const EN = {
  tabs: {
    home: "Home",
    plan: "Plan",
    chat: "Float.ai",
    protect: "Protect",
    borrow: "Borrow",
  },
  greetings: {
    morning: "Good morning",
    afternoon: "Good afternoon",
    evening: "Good evening",
  },
  home: {
    waterlineTitle: "Your Financial Waterline",
    healthScore: "Float Health Score",
    netWorth: "Net Worth",
    emptyWaterline: "Add a bank statement or budget to see your waterline.",
    firstStepCta: "Set up your budget",
    moneyWeather: "Money Weather",
    floatPath: "Float Path",
    bestNextAction: "Best next action",
    quickActions: "Quick Actions",
    uploadStmt: "Upload statement",
    checkMsg: "Check a message",
    addRecurring: "Add recurring",
    dueSoon: "Due soon",
    noDueSoon: "No upcoming bills in the next 7 days.",
    privacyHide: "Hide amounts",
    privacyShow: "Show amounts",
    askFloatAi: "Ask Float.ai",
    quickCash: "Quick Cash Entry",
    recentActivity: "Recent Activity",
    healthInsurance: "I have essential health insurance",
    noTransactionsTitle: "No transactions yet",
    noTransactionsBody: "Tap + Add cash above or upload a PDF/CSV statement in Plan.",
  },
  onboarding: {
    skip: "Skip",
    next: "Next",
    getStarted: "Continue",
    slides: [
      {
        title: "Plan with clarity",
        body: "Track cash flow, budgets, recurring bills, and savings goals in INR — calm by default, no noise.",
      },
      {
        title: "Protect in the first hour",
        body: "Spot UPI & KYC scams fast with deterministic risk checks and direct 1930 cybercrime guidance.",
      },
      {
        title: "Borrow smarter",
        body: "Understand indicative credit readiness and EMI trade-offs with transparent explanations.",
      },
    ],
    primerTitle: "Permissions, on your terms",
    primerBody:
      "Float never reads your SMS or sends notifications without your permission. We will only ask when you choose to scan a message or enable bill reminders.",
    primerSmsTitle: "SMS / Message Check (Optional)",
    primerSmsDesc: "Used only when you paste or share a suspicious message for scam analysis.",
    primerNotifTitle: "Bill Reminders (Optional)",
    primerNotifDesc: "Used only if you turn on due-date alerts for recurring bills.",
  },
  auth: {
    signIn: "Sign in",
    signUp: "Create account",
    email: "Email",
    password: "Password",
    fullName: "Full name",
    ageConfirm: "I confirm that I am 18 years of age or older.",
    forgotPassword: "Forgot password?",
    googleSignIn: "Continue with Google",
    phoneSignIn: "Continue with Phone OTP",
    offlineBanner: "You are offline. Showing cached view where available.",
  },
  chat: {
    title: "Float.ai",
    disclosure: "Float.ai is educational & illustrative only — not financial advice.",
    consentBanner: "AI data processing consent is required before using Float.ai.",
    grantConsent: "Grant Consent",
    placeholder: "Ask about spending, bills, or 1930 rules...",
    suggestedPrompts: "Suggested prompts",
    whyAnswer: "Why this answer?",
    stop: "Stop",
    retry: "Retry",
    newChat: "New chat",
  },
  profile: {
    title: "Profile & Settings",
    done: "Done",
    subscriptionTitle: "Subscription & Usage",
    language: "Language",
    theme: "Theme",
    hideAmounts: "Hide amounts by default",
    screenCapture: "Block screenshots on sensitive screens",
    signInMethods: "Sign-in methods",
    sessions: "Active sessions",
    exportData: "Export my data (DPDP)",
    deleteAccount: "Delete account",
    about: "About Float (v1.0.0)",
    logout: "Log out",
  },
  plan: {
    title: "Plan Hub",
    subtitle: "Budget, bills, goals, net worth & calculators",
    planningTools: "Planning tools",
    emptyBudgetTitle: "No budget plan saved yet",
    emptyBudgetBody: "Tap Monthly Budget below to set your 50/30/20 allocation.",
    budgetTitle: "Monthly Budget",
    recurringTitle: "Recurring & Bills",
    goalsTitle: "Goals & Emergency",
    netWorthTitle: "Subscriptions & Net Worth",
    calculatorsTitle: "SIP, Insurance & Tax Calculators",
    saveBudget: "Save budget",
    disclaimer: "Educational planning only — not investment advice.",
  },
  protect: {
    title: "Protect & 1930",
    subtitle: "Scam check, verified contacts & 1930 recovery",
    checkTitle: "Check Message, UPI ID, or Link",
    helpline1930: "Emergency Helpline: 1930",
    call1930: "Call 1930",
    checkScam: "Check message or link",
    disclaimer: "Float prepares drafts & checklists only — you submit via 1930, cybercrime.gov.in, or your email app.",
  },
  borrow: {
    title: "Borrow Readiness",
    subtitle: "Indicative readiness only — not a credit score",
    toolsTitle: "Borrowing tools",
    emiTitle: "EMI Affordability",
    planTitle: "Improvement Plan",
    lendersTitle: "RBI Lender Checklist",
    disclaimer: "Indicative readiness only — not a credit score, bureau pull, or loan approval.",
  },
} as const;

// needsReview
const ML = {
  tabs: {
    home: "ഹോം", // needsReview
    plan: "പ്ലാൻ", // needsReview
    chat: "Float.ai", // needsReview
    protect: "സുരക്ഷ", // needsReview
    borrow: "വായ്പ", // needsReview
  },
  greetings: {
    morning: "സുപ്രഭാതം", // needsReview
    afternoon: "ശുഭ ഉച്ചയ്ക്ക്", // needsReview
    evening: "ശുഭ സായാഹ്നം", // needsReview
  },
  home: {
    waterlineTitle: "നിങ്ങളുടെ സാമ്പത്തിക നിലവാരം", // needsReview
    healthScore: "ഫ്ലോട്ട് ഹെൽത്ത് സ്കോർ", // needsReview
    netWorth: "നെറ്റ് വർത്ത്", // needsReview
    emptyWaterline: "വാട്ടർലൈൻ കാണാൻ ബാങ്ക് സ്റ്റേറ്റ്‌മെന്റോ ബജറ്റോ ചേർക്കുക.", // needsReview
    firstStepCta: "മാസിക ബജറ്റ് ക്രമീകരിക്കുക", // needsReview
    moneyWeather: "സാമ്പത്തിക കാലാവസ്ഥ", // needsReview
    floatPath: "ഫ്ലോട്ട് പാത", // needsReview
    bestNextAction: "അടുത്ത മികച്ച ഘട്ടം", // needsReview
    quickActions: "വേഗത്തിലുള്ള പ്രവർത്തനങ്ങൾ", // needsReview
    uploadStmt: "സ്റ്റേറ്റ്‌മെന്റ് അപ്‌ലോഡ് ചെയ്യുക", // needsReview
    checkMsg: "സന്ദേശം പരിശോധിക്കുക", // needsReview
    addRecurring: "റിക്കറിംഗ് ചേർക്കുക", // needsReview
    dueSoon: "ഉടൻ വരുന്നത്", // needsReview
    noDueSoon: "അടുത്ത 7 ദിവസത്തിനുള്ളിൽ ബില്ലുകളൊന്നുമില്ല.", // needsReview
    privacyHide: "തുക മറയ്ക്കുക", // needsReview
    privacyShow: "തുക കാണിക്കുക", // needsReview
    askFloatAi: "Float.ai-യോട് ചോദിക്കുക", // needsReview
    quickCash: "വേഗത്തിലുള്ള ക്യാഷ് എൻട്രി", // needsReview
    recentActivity: "സമീപകാല ഇടപാടുകൾ", // needsReview
    healthInsurance: "എനിക്ക് അവശ്യ ആരോഗ്യ ഇൻഷുറൻസ് ഉണ്ട്", // needsReview
    noTransactionsTitle: "ഇടപാടുകൾ ഇതുവരെയില്ല", // needsReview
    noTransactionsBody: "മുകളിലെ + ക്യാഷ് ചേർക്കുക ടാപ്പ് ചെയ്യുക അല്ലെങ്കിൽ പ്ലാനിൽ സ്റ്റേറ്റ്‌മെന്റ് അപ്‌ലോഡ് ചെയ്യുക.", // needsReview
  },
  onboarding: EN.onboarding,
  auth: EN.auth,
  chat: {
    title: "Float.ai", // needsReview
    disclosure: "Float.ai പഠനത്തിന് മാത്രമാണ് — സാമ്പത്തിക ഉപദേശമല്ല.", // needsReview
    consentBanner: "Float.ai ഉപയോഗിക്കുന്നതിന് AI ഡാറ്റാ സമ്മതം ആവശ്യമാണ്.", // needsReview
    grantConsent: "സമ്മതം നൽകുക", // needsReview
    placeholder: "ചെലവുകൾ, ബില്ലുകൾ, അല്ലെങ്കിൽ 1930 നിയമങ്ങൾ ചോദിക്കുക...", // needsReview
    suggestedPrompts: "നിർദ്ദേശിച്ച ചോദ്യങ്ങൾ", // needsReview
    whyAnswer: "എന്തുകൊണ്ട് ഈ ഉത്തരം?", // needsReview
    stop: "നിർത്തുക", // needsReview
    retry: "വീണ്ടും ശ്രമിക്കുക", // needsReview
    newChat: "പുതിയ ചാറ്റ്", // needsReview
  },
  profile: {
    title: "പ്രൊഫൈലും സെറ്റിംഗ്സും", // needsReview
    done: "പൂർത്തിയായി", // needsReview
    subscriptionTitle: "സബ്സ്ക്രിപ്ഷനും ഉപയോഗവും", // needsReview
    language: "ഭാഷ", // needsReview
    theme: "തീം", // needsReview
    hideAmounts: "തുകകൾ സ്വയമേവ മറയ്ക്കുക", // needsReview
    screenCapture: "സെൻസിറ്റീവ് സ്ക്രീനുകളിൽ സ്ക്രീൻഷോട്ട് തടയുക", // needsReview
    signInMethods: "സൈൻ-ഇൻ രീതികൾ", // needsReview
    sessions: "സജീവ സെഷനുകൾ", // needsReview
    exportData: "എന്റെ ഡാറ്റ എക്സ്പോർട്ട് ചെയ്യുക (DPDP)", // needsReview
    deleteAccount: "അക്കൗണ്ട് ഇല്ലാതാക്കുക", // needsReview
    about: "Float-നെക്കുറിച്ച് (v1.0.0)", // needsReview
    logout: "ലോഗ് ഔട്ട്", // needsReview
  },
  plan: {
    title: "പ്ലാൻ ഹബ്", // needsReview
    subtitle: "ബജറ്റ്, ബില്ലുകൾ, ലക്ഷ്യങ്ങൾ, നെറ്റ് വർത്ത് & കാൽക്കുലേറ്ററുകൾ", // needsReview
    planningTools: "പ്ലാനിംഗ് ടൂളുകൾ", // needsReview
    emptyBudgetTitle: "ബജറ്റ് പ്ലാൻ ഇതുവരെ സേവ് ചെയ്തിട്ടില്ല", // needsReview
    emptyBudgetBody: "50/30/20 വിഭജനം സജ്ജീകരിക്കാൻ താഴെ മാസിക ബജറ്റ് ടാപ്പ് ചെയ്യുക.", // needsReview
    budgetTitle: "മാസിക ബജറ്റ്", // needsReview
    recurringTitle: "റിക്കറിംഗ് & ബില്ലുകൾ", // needsReview
    goalsTitle: "ലക്ഷ്യങ്ങളും എമർജൻസി ഫണ്ടും", // needsReview
    netWorthTitle: "സബ്സ്ക്രിപ്ഷനുകളും നെറ്റ് വർത്തും", // needsReview
    calculatorsTitle: "SIP, ഇൻഷുറൻസ് & ടാക്സ് കാൽക്കുലേറ്ററുകൾ", // needsReview
    saveBudget: "ബജറ്റ് സേവ് ചെയ്യുക", // needsReview
    disclaimer: "പഠന ആവശ്യങ്ങൾക്ക് മാത്രം — നിക്ഷേപ ഉപദേശമല്ല.", // needsReview
  },
  protect: {
    title: "സുരക്ഷ & 1930", // needsReview
    subtitle: "തട്ടിപ്പ് പരിശോധന, ഔദ്യോഗിക നമ്പറുകൾ & 1930 സഹായം", // needsReview
    checkTitle: "സന്ദേശം, UPI ID, അല്ലെങ്കിൽ ലിങ്ക് പരിശോധിക്കുക", // needsReview
    helpline1930: "അടിയന്തര ഹെൽപ്പ്‌ലൈൻ: 1930", // needsReview
    call1930: "1930 വിളിക്കുക", // needsReview
    checkScam: "സന്ദേശം / ലിങ്ക് പരിശോധിക്കുക", // needsReview
    disclaimer: "Float ഡ്രാഫ്റ്റുകളും ചെക്ക്‌ലിസ്റ്റുകളും മാത്രം തയ്യാറാക്കുന്നു — 1930, cybercrime.gov.in, അല്ലെങ്കിൽ ഇമെയിൽ വഴി നിങ്ങൾ സമർപ്പിക്കുക.", // needsReview
  },
  borrow: {
    title: "വായ്പാ സന്നദ്ധത", // needsReview
    subtitle: "സൂചക സന്നദ്ധത മാത്രം — ക്രെഡിറ്റ് സ്കോർ അല്ല", // needsReview
    toolsTitle: "വായ്പാ ടൂളുകൾ", // needsReview
    emiTitle: "EMI താങ്ങാവുന്ന പരിധി", // needsReview
    planTitle: "മെച്ചപ്പെടുത്തൽ പദ്ധതി", // needsReview
    lendersTitle: "RBI ലെൻഡർ ചെക്ക്‌ലിസ്റ്റ്", // needsReview
    disclaimer: "സൂചക സന്നദ്ധത മാത്രം — ക്രെഡിറ്റ് സ്കോർ, ബ്യൂറോ പരിശോധന, അല്ലെങ്കിൽ വായ്പാ അംഗീകാരമല്ല.", // needsReview
  },
} as const;

// needsReview
const MANGLISH = {
  tabs: {
    home: "Home", // needsReview
    plan: "Plan", // needsReview
    chat: "Float.ai", // needsReview
    protect: "Protect", // needsReview
    borrow: "Borrow", // needsReview
  },
  greetings: {
    morning: "Suprabhatham", // needsReview
    afternoon: "Nalla ucha", // needsReview
    evening: "Subha sayahnam", // needsReview
  },
  home: {
    waterlineTitle: "Ningalude Financial Waterline", // needsReview
    healthScore: "Float Health Score", // needsReview
    netWorth: "Net Worth", // needsReview
    emptyWaterline: "Waterline kaanan bank statement allengil budget add cheyyuka.", // needsReview
    firstStepCta: "Monthly budget set cheyyuka", // needsReview
    moneyWeather: "Money Weather", // needsReview
    floatPath: "Float Path", // needsReview
    bestNextAction: "Adutha best action", // needsReview
    quickActions: "Quick Actions", // needsReview
    uploadStmt: "Statement upload cheyyuka", // needsReview
    checkMsg: "Message check cheyyuka", // needsReview
    addRecurring: "Recurring add cheyyuka", // needsReview
    dueSoon: "Udane varunnathu", // needsReview
    noDueSoon: "Adutha 7 divasathil bills onnum illa.", // needsReview
    privacyHide: "Amount maraykkuka", // needsReview
    privacyShow: "Amount kanikkuka", // needsReview
    askFloatAi: "Float.ai-yodu chodikkuka", // needsReview
    quickCash: "Vegathil Cash Entry", // needsReview
    recentActivity: "Adutha idapadukal", // needsReview
    healthInsurance: "Enikku avashya health insurance undu", // needsReview
    noTransactionsTitle: "Transactions onnum illa", // needsReview
    noTransactionsBody: "Mukalil + Add cash tap cheyyuka allengil Plan-il statement upload cheyyuka.", // needsReview
  },
  onboarding: EN.onboarding,
  auth: EN.auth,
  chat: {
    title: "Float.ai", // needsReview
    disclosure: "Float.ai educational mathram aanu — financial advice alla.", // needsReview
    consentBanner: "Float.ai upayogikkan AI data processing consent venam.", // needsReview
    grantConsent: "Consent nalkuka", // needsReview
    placeholder: "Spending, bills, allengil 1930 rules chodikkuka...", // needsReview
    suggestedPrompts: "Suggested chodyangal", // needsReview
    whyAnswer: "Enthukondu ee utharam?", // needsReview
    stop: "Nirthuka", // needsReview
    retry: "Veendum try cheyyuka", // needsReview
    newChat: "Puthiya chat", // needsReview
  },
  profile: {
    title: "Profile & Settings", // needsReview
    done: "Kazhinju", // needsReview
    subscriptionTitle: "Subscription & Upayogam", // needsReview
    language: "Bhasha", // needsReview
    theme: "Theme", // needsReview
    hideAmounts: "Amounts default aayi maraykkuka", // needsReview
    screenCapture: "Sensitive screens-il screenshot block cheyyuka", // needsReview
    signInMethods: "Sign-in reethikal", // needsReview
    sessions: "Active sessions", // needsReview
    exportData: "Ente data export cheyyuka (DPDP)", // needsReview
    deleteAccount: "Account delete cheyyuka", // needsReview
    about: "Float-ne kurichu (v1.0.0)", // needsReview
    logout: "Log out", // needsReview
  },
  plan: {
    title: "Plan Hub", // needsReview
    subtitle: "Budget, bills, goals, net worth & calculators", // needsReview
    planningTools: "Planning tools", // needsReview
    emptyBudgetTitle: "Budget plan ithuvare save cheythittilla", // needsReview
    emptyBudgetBody: "50/30/20 allocation set cheyyan thazhe Monthly Budget tap cheyyuka.", // needsReview
    budgetTitle: "Monthly Budget", // needsReview
    recurringTitle: "Recurring & Bills", // needsReview
    goalsTitle: "Goals & Emergency", // needsReview
    netWorthTitle: "Subscriptions & Net Worth", // needsReview
    calculatorsTitle: "SIP, Insurance & Tax Calculators", // needsReview
    saveBudget: "Budget save cheyyuka", // needsReview
    disclaimer: "Educational planning mathram — investment advice alla.", // needsReview
  },
  protect: {
    title: "Protect & 1930", // needsReview
    subtitle: "Scam check, verified contacts & 1930 recovery", // needsReview
    checkTitle: "Message, UPI ID, allengil Link check cheyyuka", // needsReview
    helpline1930: "Emergency Helpline: 1930", // needsReview
    call1930: "1930 vilikkuka", // needsReview
    checkScam: "Message allengil link check cheyyuka", // needsReview
    disclaimer: "Float drafts & checklists mathram thiyyarakkunnu — 1930, cybercrime.gov.in, allengil email vazhi ningal submit cheyyuka.", // needsReview
  },
  borrow: {
    title: "Borrow Readiness", // needsReview
    subtitle: "Indicative readiness mathram — credit score alla", // needsReview
    toolsTitle: "Borrowing tools", // needsReview
    emiTitle: "EMI Affordability", // needsReview
    planTitle: "Improvement Plan", // needsReview
    lendersTitle: "RBI Lender Checklist", // needsReview
    disclaimer: "Indicative readiness mathram — credit score, bureau pull, allengil loan approval alla.", // needsReview
  },
} as const;

export function getTranslation(lang: Language = "en") {
  if (lang === "ml") return ML;
  if (lang === "manglish") return MANGLISH;
  return EN;
}
