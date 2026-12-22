/**
 * Core type definitions matching backend FastAPI schemas.
 */

// --- Auth & Consent Types ---
export interface AuthCapabilitiesResponse {
  google: boolean;
  phone: boolean;
  email: boolean;
  google_client_id?: string | null;
}

export interface RegisterRequest {
  email: string;
  password: string;
  full_name: string;
  terms_accepted: boolean;
  privacy_accepted?: boolean;
  ai_data_processing_consent: boolean;
  consent_version?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface GoogleAuthRequest {
  id_token: string;
}

export interface PhoneOtpRequest {
  phone_number: string;
}

export interface PhoneOtpVerifyRequest {
  phone_number: string;
  otp: string;
  full_name?: string;
}

export interface PasswordResetRequest {
  email: string;
}

export interface PasswordResetConfirmRequest {
  token: string;
  new_password: string;
}

export interface SetPasswordRequest {
  password: string;
}

export interface ReauthRequest {
  method: "password" | "google" | "phone";
  password?: string;
  id_token?: string;
  phone_number?: string;
  otp?: string;
}

export interface PhoneLinkRequest {
  phone_number: string;
  otp?: string;
}

export interface EmailVerifyRequest {
  email?: string;
}

export interface EmailVerifyConfirmRequest {
  token: string;
}

export interface RefreshTokenRequest {
  refresh_token: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  user_id: string;
  email?: string;
  full_name: string;
  consent_given?: boolean;
}

export interface MessageResponse {
  message: string;
  cooldown_seconds?: number;
}

export interface UserSessionItem {
  id: string;
  created_at: string;
  last_active_at: string;
  user_agent?: string;
  ip_address_mask?: string;
  is_current?: boolean;
}

export interface AuthMethodItem {
  id: string;
  provider: string;
  identifier?: string;
  created_at: string;
}

export interface AuthMethodsResponse {
  has_password: boolean;
  methods: AuthMethodItem[];
}

export interface UserProfileResponse {
  id: string;
  email?: string;
  phone_number?: string;
  full_name: string;
  is_active: boolean;
  terms_accepted: boolean;
  privacy_accepted: boolean;
  ai_data_processing_consent: boolean;
}

export interface ConsentUpdateRequest {
  terms_accepted?: boolean;
  privacy_accepted?: boolean;
  ai_data_processing_consent?: boolean;
  consent_version?: string;
}

export interface ConsentState {
  terms_accepted: boolean;
  privacy_accepted?: boolean;
  ai_data_processing_consent: boolean;
  consent_version?: string;
  updated_at?: string;
}

export interface ConsentResponse {
  status: string;
  user_id: string;
  consent: ConsentState;
}

// --- Plan & Statement Types ---
export interface AccountResponse {
  id: string;
  user_id: string;
  name: string;
  account_type: "savings" | "checking" | "credit_card" | string;
  institution_name: string;
  account_number_mask: string;
  currency: string;
  current_balance: number;
  created_at: string;
}

export interface CreateAccountRequest {
  name: string;
  account_type: string;
  institution_name: string;
  account_number_mask?: string;
  currency?: "INR";
  initial_balance?: number;
}

export interface UploadStatementRequest {
  account_id: string;
  format?: "csv" | "sms" | "pdf";
  content: string;
}

export interface StatementUploadSummary {
  account_id: string;
  total_parsed: number;
  imported_count: number;
  duplicates_skipped: number;
  sample_imported: Array<{
    date: string;
    description: string;
    amount: number;
    transaction_type: string;
    category: string;
  }>;
}

export interface CategorySpending {
  category: string;
  total_amount: number;
  count: number;
}

export interface MonthlyBreakdown {
  month: string;
  inflow: number;
  outflow: number;
  net_savings: number;
  savings_rate_pct?: number;
}

export interface CashFlowSummary {
  period_start?: string;
  period_end?: string;
  total_inflow: number;
  total_outflow: number;
  net_savings: number;
  savings_rate?: number;
  monthly_breakdown?: MonthlyBreakdown[];
  top_categories?: CategorySpending[];
}

export type BucketType = "needs" | "wants" | "savings" | "income";
export type PaymentMode = "cash" | "upi" | "card" | "other";

export interface TransactionRecord {
  id: string;
  account_id: string;
  user_id?: string;
  date: string;
  amount: number;
  transaction_type: "debit" | "credit" | string;
  category: string;
  bucket?: BucketType | string;
  description: string;
  description_cleaned?: string;
  merchant?: string | null;
  channel?: PaymentMode | string | null;
  is_recurring?: boolean;
  source?: string;
}

export interface CreateManualTransactionRequest {
  account_id: string;
  amount: number;
  transaction_type: "debit" | "credit";
  description: string;
  category?: string;
  transaction_date?: string;
  payment_mode?: PaymentMode;
  merchant?: string;
  always_for_merchant?: boolean;
  client_request_id?: string;
}

export interface UpdateTransactionRequest {
  amount?: number;
  transaction_type?: "debit" | "credit";
  description?: string;
  category?: string;
  transaction_date?: string;
  payment_mode?: PaymentMode;
  merchant?: string;
  always_for_merchant?: boolean;
}

export interface CategoryTaxonomyItem {
  id: string | null;
  name: string;
  bucket: BucketType;
  is_custom: boolean;
  is_archived: boolean;
}

export interface CategoriesListResponse {
  categories: CategoryTaxonomyItem[];
  recent: string[];
}

export interface CreateCategoryRequest {
  name: string;
  bucket: BucketType;
}

export interface UpdateCategoryRequest {
  name?: string;
  bucket?: BucketType;
  is_archived?: boolean;
}

export interface MerchantCategoryRule {
  id: string;
  merchant_key: string;
  merchant_display: string;
  category: string;
  created_at: string;
}

// --- Protect Types ---
export interface ScamCheckRequest {
  message: string;
  language_hint?: "en" | "ml" | "manglish";
}

export interface ScamIndicator {
  category: string;
  weight: number;
  matched_patterns: string[];
  explanation: string;
}

export interface ScamAnalysis {
  is_scam: boolean;
  risk_tier: "SAFE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | string;
  risk_score: number;
  summary?: string;
  reasons?: string[];
  detected_indicators?: ScamIndicator[];
  recommendations?: string[];
  detected_patterns?: string[];
  helpline_contact?: string;
}

export interface ScamCheckResponse {
  status?: string;
  check_id?: string;
  analysis: ScamAnalysis;
}

export interface RecoveryChecklistStep {
  step: string;
  title: string;
  status: "pending" | "completed" | string;
  completed_at?: string | null;
}

export interface RecoveryCaseCreateRequest {
  scam_type: "phishing" | "upi_fraud" | "card_fraud" | "loan_app" | "other" | string;
  amount_lost?: number;
  incident_date?: string;
  platform?: string;
  channel?: string;
  bank_name?: string;
  transaction_reference?: string;
  beneficiary_vpa_or_account?: string;
  notes?: string;
  reminders_enabled?: boolean;
  incident_summary: string;
}

export interface RecoveryCaseResponse {
  id: string;
  user_id: string;
  scam_type: string;
  amount_lost?: number;
  incident_date?: string;
  platform?: string;
  channel?: string;
  bank_name?: string | null;
  transaction_reference?: string | null;
  beneficiary_masked?: string | null;
  ncrp_ack_number?: string | null;
  bank_complaint_ref?: string | null;
  fir_number?: string | null;
  notes_masked?: string | null;
  reminders_enabled?: boolean;
  status: "reported" | "in_progress" | "resolved" | string;
  incident_summary?: string;
  incident_summary_masked?: string;
  created_at: string;
  updated_at?: string;
  checklist?: RecoveryChecklistStep[];
  next_step?: { step: string; title: string } | null;
  progress?: { completed: number; total: number };
  verified_bank_contact?: {
    institution: string;
    toll_free_number?: string;
    fraud_reporting_email?: string | null;
    website?: string;
    source_url?: string;
    last_verified_at?: string;
    fallback_notice?: string;
    matched?: boolean;
  };
}

export interface RecoveryCaseUpdateRequest {
  status?: "reported" | "in_progress" | "resolved";
  completed_step?: string;
  uncomplete_step?: string;
  ncrp_ack_number?: string;
  bank_complaint_ref?: string;
  fir_number?: string;
  notes?: string;
  reminders_enabled?: boolean;
}

export interface GenerateCaseDraftRequest {
  draft_kind: "bank_email" | "portal_sheet" | "police_letter" | "beneficiary_freeze";
  language?: "en" | "ml" | "manglish";
  victim_name?: string;
  account_number_mask?: string;
}

export interface RecoveryDraftResponse {
  draft_kind: string;
  language: string;
  needs_review: boolean;
  subject: string;
  body: string;
  recipient_email: string | null;
  verified_contact: Record<string, unknown>;
  portal_url: string;
  helpline: string;
  mailto_url: string;
  mailto_truncated: boolean;
  missing_fields: string[];
  generated_at: string;
}

export interface RecoveryReminderItem {
  id: string;
  case_id: string;
  milestone_key: "24h" | "3d" | "7d" | string;
  scheduled_for: string;
  sent_at: string | null;
  is_read: boolean;
  title: string;
  body: string;
}

export interface VerifiedContact {
  id: string;
  institution_name: string;
  category: "bank" | "police" | "regulator" | "telecom";
  official_phone: string;
  official_email?: string;
  official_portal?: string;
  helpline_type: string;
  verified_at: string;
}

// --- Borrow Types ---
export interface BorrowFactorItem {
  feature: string;
  label: string;
  value: number | null;
  impact: number;
  direction: string;
  description: string;
}

export interface BorrowRecommendationItem {
  category: string;
  title: string;
  action: string;
}

export interface BorrowAssessResponse {
  id?: string;
  assessment_id?: string;
  mode?: string;
  model_version?: string;
  feature_version?: string;
  default_probability?: number;
  readiness_band: "Tier 1 - Strong" | "Tier 2 - Moderate" | "Tier 3 - Building" | string;
  readiness_score?: number;
  summary?: string;
  top_factors?: BorrowFactorItem[];
  positive_factors: Array<BorrowFactorItem | string>;
  negative_factors?: Array<BorrowFactorItem | string>;
  recommendations?: BorrowRecommendationItem[];
  areas_for_improvement?: string[];
  recommended_actions?: string[];
  legal_disclaimer: string;
  assessed_at?: string;
  created_at?: string;
}

// --- Assistant & RAG Types ---
export interface CitationItem {
  chunk_id: string;
  source_title: string;
  source_url?: string;
  publisher?: string;
  publication_date?: string;
}

export interface KnowledgeQuestionRequest {
  question: string;
  language_hint?: "en" | "ml" | "manglish";
}

export interface KnowledgeAnswerResponse {
  status: "answered" | "insufficient_evidence" | "refusal" | "degraded_fallback";
  answer: string;
  citations: CitationItem[];
  confidence: "high" | "medium" | "low";
  disclaimer: string;
  refusal_reason?: string | null;
  degraded?: boolean;
  trace_id?: string;
}

export interface AssistantChatRequest {
  question: string;
  language_hint?: "en" | "ml" | "manglish";
}

export type ScreenRouteKey = "plan" | "protect" | "borrow" | "profile" | "goals" | "recurring" | "budget";

export interface OpenScreenAction {
  type: "open_screen";
  route_key: ScreenRouteKey;
  label: string;
}

export interface DraftCardAction {
  type: "draft_card";
  draft_kind: "goal" | "recurring" | "budget";
  title: string;
  summary: string;
  payload: Record<string, unknown>;
}

export type AssistantAction = OpenScreenAction | DraftCardAction;

export interface AssistantChatResponse {
  status: "success" | "clarification_needed" | "insufficient_evidence" | "refusal" | "degraded_fallback";
  answer: string;
  suggested_next_actions?: string[];
  actions?: AssistantAction[];
  citations?: CitationItem[];
  disclaimer?: string;
  trace_id?: string;
}

export interface ConversationPurgeRequest {
  confirm: boolean;
  confirmation_phrase: "DELETE_MY_CONVERSATIONS";
}

export interface ConversationPurgeResponse {
  status: "purged";
  deleted_messages_count: number;
  purged_at: string;
}

// --- Budget Plan & Recurring Types ---
export interface BudgetPlanItem {
  id: string;
  month: string;
  version: number;
  monthly_income_paise: number;
  extra_income_paise: number;
  total_income_paise: number;
  income_mode: "fixed" | "irregular_avg" | "irregular_conservative";
  irregular_months: number;
  needs_pct: number;
  wants_pct: number;
  savings_pct: number;
  needs_paise: number;
  wants_paise: number;
  savings_paise: number;
  category_mappings: Record<string, "needs" | "wants" | "savings">;
  updated_at: string;
}

export interface BudgetPlanActuals {
  has_transactions: boolean;
  transaction_count: number;
  actual_needs_paise: number;
  actual_wants_paise: number;
  actual_savings_paise: number;
  recurring_needs_paise: number;
  warnings: string[];
}

export interface BudgetPlanOverviewResponse {
  month: string;
  plan: BudgetPlanItem | null;
  actuals: BudgetPlanActuals;
  irregular_avg_paise: number;
  presets: Record<string, { needs: number; wants: number; savings: number }>;
  default_category_mappings: Record<string, "needs" | "wants" | "savings">;
  educational_disclaimer: string;
}

export interface BudgetPlanUpsertRequest {
  month?: string;
  monthly_income_paise: number;
  extra_income_paise?: number;
  income_mode?: "fixed" | "irregular_avg" | "irregular_conservative";
  irregular_months?: number;
  needs_pct: number;
  wants_pct: number;
  savings_pct: number;
  category_mappings?: Record<string, "needs" | "wants" | "savings">;
  expected_version?: number | null;
}

export interface RecurringCommitmentItem {
  id: string;
  user_id: string;
  name: string;
  category: string;
  amount_type: "fixed" | "variable_band";
  expected_amount: number;
  min_amount: number | null;
  max_amount: number | null;
  frequency: "weekly" | "monthly" | "quarterly" | "yearly";
  due_rule_day: number;
  merchant: string | null;
  merchant_keywords?: string[] | null;
  start_date?: string | null;
  end_date?: string | null;
  version: number;
  is_active: boolean;
  origin: string;
  created_at: string;
}

export interface DeclareCommitmentRequest {
  name: string;
  category: string;
  amount_type?: "fixed" | "variable_band";
  expected_amount: number;
  min_amount?: number | null;
  max_amount?: number | null;
  frequency: "weekly" | "monthly" | "quarterly" | "yearly";
  due_rule_day: number;
  merchant?: string | null;
  merchant_keywords?: string[] | null;
  start_date?: string | null;
  end_date?: string | null;
  origin?: "declared" | "suggested_confirmed";
}

export interface UpdateCommitmentRequest {
  name?: string;
  category?: string;
  amount_type?: "fixed" | "variable_band";
  expected_amount?: number;
  min_amount?: number | null;
  max_amount?: number | null;
  frequency?: "weekly" | "monthly" | "quarterly" | "yearly";
  due_rule_day?: number;
  merchant?: string | null;
  merchant_keywords?: string[] | null;
  start_date?: string | null;
  end_date?: string | null;
  is_active?: boolean;
  expected_version?: number;
}

export interface BillReminderItem {
  occurrence_id: string;
  commitment_id: string;
  name: string;
  category: string;
  due_date: string;
  expected_amount: number;
  status: string;
  days_delta: number;
  mismatch_flag?: string | null;
  mismatch_reason?: string | null;
}

export interface BillRemindersResponse {
  due_soon: BillReminderItem[];
  overdue: BillReminderItem[];
}

export interface RecurringSuggestionItem {
  merchant: string;
  suggested_name: string;
  category: string;
  expected_amount: number;
  frequency: "monthly";
  due_rule_day: number;
  confidence: "high" | "medium";
  detected_occurrences_count: number;
}

export interface SipCalculatorRequest {
  mode?: "forward" | "reverse";
  monthly_sip_paise?: number;
  target_amount_paise?: number;
  lumpsum_paise?: number;
  years: number;
  expected_return_pct?: number;
  step_up_type?: "none" | "percent" | "amount";
  step_up_interval_months?: 1 | 2 | 3 | 6 | 12;
  step_up_percent?: number;
  step_up_amount_paise?: number;
  adjust_for_inflation?: boolean;
  inflation_pct?: number;
  max_income_share_pct?: number;
}

export interface YearlySipRowOut {
  year: number;
  invested_paise: number;
  nominal_value_paise: number;
  real_value_paise: number;
  returns_paise: number;
  monthly_contribution_paise: number;
}

export interface SipScenarioOut {
  label: string;
  annual_return_pct: string;
  nominal_corpus_paise: number;
  real_corpus_paise: number;
  total_invested_paise: number;
  nominal_gain_paise: number;
}

export interface SipProjectionResponse {
  mode: "forward" | "reverse";
  monthly_sip_paise: number;
  target_amount_paise?: number | null;
  required_starting_sip_paise?: number | null;
  lumpsum_paise: number;
  years: number;
  expected_return_pct: string;
  step_up_type: "none" | "percent" | "amount";
  step_up_interval_months: number;
  step_up_percent: string;
  step_up_amount_paise: number;
  adjust_for_inflation: boolean;
  inflation_pct: string;
  total_invested_paise: number;
  estimated_returns_paise: number;
  projected_nominal_paise: number;
  projected_real_paise: number;
  plain_sip_invested_paise: number;
  plain_sip_nominal_paise: number;
  extra_from_stepup_paise: number;
  yearly_schedule: YearlySipRowOut[];
  illustrative_scenarios: SipScenarioOut[];
  assumptions: string[];
  disclaimer: string;
  final_monthly_contribution_paise: number;
  final_monthly_contribution_year: number;
  unrealistic_contribution_warning: boolean;
  unrealistic_warning_reason?: string | null;
}

export interface InsuranceGapRequest {
  annual_income_paise: number;
  dependants: number;
  existing_life_cover_paise: number;
  existing_health_cover_paise: number;
  liabilities_paise?: number;
}

export interface InsuranceGapResponse {
  annual_income_paise: number;
  dependants: number;
  existing_life_cover_paise: number;
  recommended_life_cover_paise: number;
  life_cover_gap_paise: number;
  life_status: "covered" | "gap" | "no_dependants_note";
  existing_health_cover_paise: number;
  recommended_health_cover_paise: number;
  health_cover_gap_paise: number;
  health_status: "covered" | "gap";
  assumptions: string[];
  disclaimer: string;
  final_monthly_contribution_paise: number;
  final_monthly_contribution_year: number;
  unrealistic_contribution_warning: boolean;
  unrealistic_warning_reason?: string | null;
}

export interface TaxCompareRequest {
  gross_income_paise: number;
  is_salaried?: boolean;
  deduction_80c_paise?: number;
  deduction_80d_paise?: number;
  other_deductions_paise?: number;
}

export interface RegimeBreakdownOut {
  regime: string;
  gross_income_paise: number;
  total_deductions_paise: number;
  taxable_income_paise: number;
  slab_tax_paise: number;
  rebate_87a_paise: number;
  cess_paise: number;
  total_tax_paise: number;
}

export interface TaxComparisonResponse {
  version: string;
  financial_year: string;
  as_of: string;
  source_url: string;
  verified: boolean;
  needs_verified_parameters: boolean;
  old_regime: RegimeBreakdownOut;
  new_regime: RegimeBreakdownOut;
  lower_tax_regime: "old" | "new" | "equal";
  estimated_difference_paise: number;
  educational_notice: string;
}

// --- Float Health Score Types ---
export interface HealthScoreComponent {
  key: string;
  label: string;
  status: "available" | "insufficient_data";
  score?: number | null;
  weight: number;
  value_display: string;
  why: string;
  educational_tip: string;
}

export interface FloatPathStep {
  priority: number;
  pillar: "Protect" | "Plan" | "Borrow-ready";
  title: string;
  why: string;
  href: string;
}

export interface HealthScoreHistoryPoint {
  recorded_at: string;
  score?: number | null;
  band: string;
  formula_version: string;
}

export interface HealthScoreResponse {
  formula_version: string;
  month: string;
  overall_score?: number | null;
  band: "strong" | "steady" | "building" | "needs_attention" | "insufficient_data";
  confidence: "high" | "medium" | "low";
  available_components: number;
  total_components: number;
  has_essential_insurance?: boolean | null;
  components: HealthScoreComponent[];
  best_next_action?: FloatPathStep | null;
  float_path: FloatPathStep[];
  history: HealthScoreHistoryPoint[];
  delta_from_previous?: number | null;
  version_changed: boolean;
  disclaimer: string;
}

export interface HealthInsuranceFlagRequest {
  has_essential_insurance: boolean | null;
}

// --- Goals & Emergency Fund Types ---
export interface GoalItemOut {
  id: string;
  name: string;
  target_amount_paise: number;
  saved_paise: number;
  over_saved_paise: number;
  remaining_paise: number;
  target_date: string;
  priority: number;
  version: number;
  months_remaining: number;
  is_past_due: boolean;
  is_funded: boolean;
  suggested_monthly_paise: number;
  allocated_monthly_paise: number;
  feasible: boolean;
  progress_pct: number;
}

export interface GoalsOverviewResponse {
  ist_month: string;
  budget_savings_paise?: number | null;
  total_suggested_monthly_paise: number;
  has_allocation_conflict: boolean;
  shortfall_paise: number;
  goals: GoalItemOut[];
}

export interface CreateGoalRequest {
  name: string;
  target_amount_paise: number;
  saved_paise?: number;
  target_date: string;
  priority?: number;
}

export interface UpdateGoalRequest {
  name?: string;
  target_amount_paise?: number;
  saved_paise?: number;
  target_date?: string;
  priority?: number;
  expected_version?: number;
}

export interface EmergencyFundResponse {
  ist_month: string;
  target_months: number;
  needs_paise: number;
  essential_recurring_paise: number;
  essential_monthly_paise: number;
  target_amount_paise: number;
  saved_paise: number;
  liquid_accounts_paise: number;
  effective_saved_paise: number;
  over_saved_paise: number;
  remaining_paise: number;
  progress_pct: number;
  version: number;
}

export interface UpdateEmergencyFundRequest {
  target_months: number;
  saved_paise: number;
  expected_version?: number;
}

// --- Subscriptions & Net Worth Types ---
export interface SubscriptionLeakItem {
  leak_key: string;
  merchant: string;
  rules_triggered: string[];
  monthly_amount_paise: number;
  annual_cost_paise: number;
  decision: "undecided" | "keep" | "cancel";
  explanation: string;
}

export interface SubscriptionLeaksResponse {
  total_leaks: number;
  estimated_yearly_savings_paise: number;
  potential_yearly_savings_paise: number;
  leaks: SubscriptionLeakItem[];
}

export interface NetWorthItem {
  id: string;
  name: string;
  item_type: "asset" | "liability";
  category: string;
  amount_paise: number;
  version: number;
  valued_at: string;
  is_stale: boolean;
  days_since_update: number;
}

export interface NetWorthSnapshot {
  id: string;
  snapshot_date: string;
  total_assets_paise: number;
  total_liabilities_paise: number;
  net_worth_paise: number;
}

export interface NetWorthOverviewResponse {
  total_assets_paise: number;
  total_liabilities_paise: number;
  net_worth_paise: number;
  is_negative: boolean;
  stale_count: number;
  items: NetWorthItem[];
  snapshots: NetWorthSnapshot[];
}

export interface CreateNetWorthItemRequest {
  name: string;
  item_type: "asset" | "liability";
  category?: string;
  amount_paise: number;
  valued_at?: string;
}

export interface UpdateNetWorthItemRequest {
  name?: string;
  category?: string;
  amount_paise?: number;
  valued_at?: string;
  expected_version?: number;
}

// --- Billing & Entitlements Types ---
export interface PlanLimits {
  uploads_per_month: number;
  chat_per_day: number;
  history_months: number;
  goals: number;
  recurring: number;
  saved_sip_scenarios: number;
  pdf_reports: boolean;
  leak_alerts: boolean;
  email_reminders: boolean;
  [key: string]: number | boolean;
}

export interface PlanUsage {
  uploads_per_month: number;
  chat_per_day: number;
  goals: number;
  recurring: number;
  saved_sip_scenarios: number;
  [key: string]: number;
}

export interface EntitlementsResponse {
  plan: "free" | "premium_annual" | string;
  plan_version: number;
  limits: PlanLimits;
  usage: PlanUsage;
  resets_at: {
    uploads_per_month: string;
    chat_per_day: string;
  };
  renews_at: string | null;
  cancel_at_period_end: boolean;
}

export interface CheckoutResponse {
  subscription_id: string;
  plan_id: string;
  provider: string;
  amount_paise: number;
  currency: string;
  tax_inclusive: boolean;
  checkout_payload: Record<string, unknown>;
}

export interface SubscriptionResponse {
  id?: string | null;
  plan_id: string;
  status: string;
  provider?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  price_paid_paise: number;
  cancel_at_period_end: boolean;
  cancelled_at?: string | null;
}

export interface InvoiceItemResponse {
  invoice_number: string;
  subscription_id: string;
  plan_id: string;
  amount_paise: number;
  currency: string;
  tax_inclusive: boolean;
  status: string;
  issued_at: string;
}

export interface SavedSipScenarioItem {
  id: string;
  name: string;
  params: Record<string, unknown>;
  projected_corpus_paise: number;
  created_at: string;
}

export interface SmsConfigResponse {
  parser_version: string;
  sender_allowlist: string[];
}

export interface SmsConsentResponse {
  consent_type: string;
  granted: boolean;
  consent_version: string;
  granted_at?: string | null;
  revoked_at?: string | null;
}

export interface SmsTransactionIn {
  dedupe_key?: string;
  bank_name: string;
  account_last4: string;
  amount_paise: number;
  direction: "debit" | "credit";
  transaction_at: string;
  counterparty: string;
  channel: "UPI" | "card" | "NEFT" | "IMPS" | "ATM" | "EMI-ECS" | "other";
  reference_id?: string | null;
  status: "posted" | "failed" | "declined" | "reversal" | "refund";
  category?: string;
  reported_balance_paise?: number | null;
  confidence_score?: number;
  parser_version?: string;
}

export interface SmsBatchIngestResponse {
  total_received: number;
  imported_count: number;
  duplicates_skipped: number;
  accounts_matched_or_created: number;
  recurring_matched: number;
}

export interface SmsPurgeResponse {
  deleted_transactions: number;
  deleted_imports: number;
}

export interface NotificationItemResponse {
  id: string;
  commitment_id?: string | null;
  type: string;
  message: string;
  due_date?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface DraftComplaintRequest {
  bank_name: string;
  account_number_mask: string;
  transaction_reference: string;
  transaction_amount: number;
  incident_date?: string;
  description?: string;
}

export interface DraftComplaintResponse {
  draft_text: string;
  helpline: string;
  portal: string;
  disclaimer?: string;
}

export interface ProfileUpdateRequest {
  full_name?: string;
  preferred_language?: "en" | "ml" | "manglish";
  theme_preference?: "light" | "dark" | "system";
}

export interface EmiAffordabilityRequest {
  principal_paise: number;
  annual_rate_pct: number;
  tenure_months: number;
  monthly_income_paise: number;
  existing_emi_paise?: number;
  include_recurring_emis?: boolean;
}

export interface EmiAffordabilityResponse {
  principal_paise: number;
  annual_rate_pct: string;
  tenure_months: number;
  monthly_income_paise: number;
  existing_emi_paise: number;
  recurring_emi_paise: number;
  new_emi_paise: number;
  total_monthly_emi_paise: number;
  total_payment_paise: number;
  total_interest_paise: number;
  emi_to_income_pct: string;
  affordability_band: "comfortable" | "stretched" | "high_burden";
  band_explanation: string;
  thresholds: { band: string; max_pct: number; note: string }[];
  disclaimer: string;
}

export interface ImprovementPlanRequest {
  what_if_emi_reduction_paise?: number;
  what_if_extra_monthly_savings_paise?: number;
}

export interface ImprovementPlanResponse {
  has_assessment: boolean;
  readiness_band: string | null;
  steps: {
    reason_key: string;
    category: string;
    title: string;
    action: string;
  }[];
  what_if: {
    baseline_dti_pct: string | null;
    adjusted_dti_pct: string | null;
    baseline_runway_months: string | null;
    adjusted_runway_months: string | null;
    emi_reduction_paise: number;
    extra_monthly_savings_paise: number;
    summary: string;
  };
  disclaimer: string;
}

export interface UpiLinkCheckRequest {
  input_text: string;
}

export interface UpiLinkCheckResponse {
  input_type: "upi_qr" | "upi_id" | "url" | "text";
  risk_level: "low" | "medium" | "high" | "critical";
  risk_score: number;
  indicators: string[];
  reasons: string[];
  next_steps: string[];
  verified_channels: {
    institution: string;
    toll_free_number: string;
    website: string;
  }[];
  disclaimer: string;
}
