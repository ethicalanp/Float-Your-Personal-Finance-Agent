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
    whyAnswer: "Why this answer?",
    stop: "Stop",
    retry: "Retry",
    newChat: "New chat",
  },
  profile: {
    title: "Profile & Settings",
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
    call1930: "Call 1930",
    checkScam: "Check message or link",
    disclaimer: "Float prepares drafts & checklists only — you submit via 1930, cybercrime.gov.in, or your email app.",
  },
  borrow: {
    title: "Borrow Readiness",
    subtitle: "Indicative readiness only — not a credit score",
    emiTitle: "EMI Affordability",
    planTitle: "Improvement Plan",
    lendersTitle: "RBI Lender Checklist",
    disclaimer: "Indicative readiness only — not a credit score, bureau pull, or loan approval.",
  },
} as const;

// needsReview
const ML = {
  ...EN,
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
    ...EN.home,
    healthScore: "ഫ്ലോട്ട് ഹെൽത്ത് സ്കോർ", // needsReview
    netWorth: "നെറ്റ് വർത്ത്", // needsReview
    bestNextAction: "അടുത്ത മികച്ച ഘട്ടം", // needsReview
    dueSoon: "ഉടൻ വരുന്നത്", // needsReview
  },
  chat: {
    ...EN.chat,
    disclosure: "Float.ai പഠനത്തിന് മാത്രമാണ് — സാമ്പത്തിക ഉപദേശമല്ല.", // needsReview
  },
  profile: {
    ...EN.profile,
    title: "പ്രൊഫൈലും സെറ്റിംഗ്സും", // needsReview
    language: "ഭാഷ", // needsReview
    theme: "തീം", // needsReview
    logout: "ലോഗ് ഔട്ട്", // needsReview
  },
  plan: {
    ...EN.plan,
    title: "പ്ലാൻ ഹബ്", // needsReview
    budgetTitle: "മാസിക ബജറ്റ്", // needsReview
    recurringTitle: "റിക്കറിംഗ് & ബില്ലുകൾ", // needsReview
    goalsTitle: "ലക്ഷ്യങ്ങളും എമർജൻസി ഫണ്ടും", // needsReview
    disclaimer: "പഠന ആവശ്യങ്ങൾക്ക് മാത്രം — നിക്ഷേപ ഉപദേശമല്ല.", // needsReview
  },
  protect: {
    ...EN.protect,
    title: "സുരക്ഷ & 1930", // needsReview
    call1930: "1930 വിളിക്കുക", // needsReview
    checkScam: "സന്ദേശം / ലിങ്ക് പരിശോധിക്കുക", // needsReview
  },
  borrow: {
    ...EN.borrow,
    title: "വായ്പാ സന്നദ്ധത", // needsReview
    disclaimer: "സൂചക സന്നദ്ധത മാത്രം — ക്രെഡിറ്റ് സ്കോർ അല്ല.", // needsReview
  },
} as const;

// needsReview
const MANGLISH = {
  ...EN,
  tabs: {
    home: "Home", // needsReview
    plan: "Plan", // needsReview
    chat: "Float.ai", // needsReview
    protect: "Protect", // needsReview
    borrow: "Borrow", // needsReview
  },
  greetings: {
    morning: "Suprabhatham", // needsReview
    afternoon: "Good afternoon", // needsReview
    evening: "Good evening", // needsReview
  },
  home: {
    ...EN.home,
    healthScore: "Float Health Score", // needsReview
    bestNextAction: "Best next action", // needsReview
    dueSoon: "Udane varunnathu", // needsReview
  },
  chat: {
    ...EN.chat,
    disclosure: "Float.ai educational mathram aanu — financial advice alla.", // needsReview
  },
  profile: {
    ...EN.profile,
    title: "Profile & Settings", // needsReview
    logout: "Log out", // needsReview
  },
  plan: {
    ...EN.plan,
    title: "Plan Hub", // needsReview
    budgetTitle: "Monthly Budget", // needsReview
    disclaimer: "Educational planning mathram — investment advice alla.", // needsReview
  },
  protect: {
    ...EN.protect,
    title: "Protect & 1930", // needsReview
    call1930: "1930 vilikkuka", // needsReview
    checkScam: "Message allengil link check cheyyuka", // needsReview
  },
  borrow: {
    ...EN.borrow,
    title: "Borrow Readiness", // needsReview
    disclaimer: "Indicative readiness mathram — credit score alla.", // needsReview
  },
} as const;

export function getTranslation(lang: Language = "en") {
  if (lang === "ml") return ML;
  if (lang === "manglish") return MANGLISH;
  return EN;
}
