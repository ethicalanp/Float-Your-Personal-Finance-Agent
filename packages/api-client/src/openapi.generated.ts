// AUTO-GENERATED from FastAPI app.openapi() via `npm --prefix packages/api-client run generate`.
// Do not edit manually.

export const OPENAPI_TITLE = "Personal Finance Agent" as const;
export const OPENAPI_VERSION = "0.1.0" as const;

export interface OpenApiPaths {
  "/api/v1/assistant/chat": "POST";
  "/api/v1/assistant/chat/stream": "POST";
  "/api/v1/assistant/conversations": "DELETE" | "GET";
  "/api/v1/assistant/conversations/{conversation_id}": "DELETE" | "PATCH";
  "/api/v1/assistant/conversations/{conversation_id}/messages": "GET";
  "/api/v1/assistant/drafts": "POST";
  "/api/v1/assistant/drafts/{draft_id}/confirm": "POST";
  "/api/v1/assistant/drafts/{draft_id}/discard": "POST";
  "/api/v1/assistant/drafts/{draft_id}/export": "GET";
  "/api/v1/assistant/feedback": "POST";
  "/api/v1/assistant/health": "GET";
  "/api/v1/assistant/health/details": "GET";
  "/api/v1/assistant/knowledge": "POST";
  "/api/v1/assistant/metrics": "GET";
  "/api/v1/assistant/ready": "GET";
  "/api/v1/assistant/status": "GET";
  "/api/v1/assistant/traces/{trace_id}": "GET";
  "/api/v1/auth/capabilities": "GET";
  "/api/v1/auth/consent": "POST";
  "/api/v1/auth/google": "POST";
  "/api/v1/auth/link/google": "POST";
  "/api/v1/auth/link/phone": "POST";
  "/api/v1/auth/link/phone/request-otp": "POST";
  "/api/v1/auth/link/phone/verify-otp": "POST";
  "/api/v1/auth/link/{provider}": "DELETE";
  "/api/v1/auth/login": "POST";
  "/api/v1/auth/logout": "POST";
  "/api/v1/auth/logout-all": "POST";
  "/api/v1/auth/me": "GET";
  "/api/v1/auth/methods": "GET";
  "/api/v1/auth/password": "POST";
  "/api/v1/auth/password-reset/confirm": "POST";
  "/api/v1/auth/password-reset/request": "POST";
  "/api/v1/auth/phone/request-otp": "POST";
  "/api/v1/auth/phone/verify-otp": "POST";
  "/api/v1/auth/reauth": "POST";
  "/api/v1/auth/refresh": "POST";
  "/api/v1/auth/register": "POST";
  "/api/v1/auth/sessions": "GET";
  "/api/v1/auth/sessions/{session_id}": "DELETE";
  "/api/v1/auth/verify-email/confirm": "POST";
  "/api/v1/auth/verify-email/request": "POST";
  "/api/v1/billing/cancel": "POST";
  "/api/v1/billing/checkout": "POST";
  "/api/v1/billing/fake/complete": "POST";
  "/api/v1/billing/invoices": "GET";
  "/api/v1/billing/notifications": "GET";
  "/api/v1/billing/subscription": "GET";
  "/api/v1/billing/webhooks/{provider}": "POST";
  "/api/v1/borrow/assess": "POST";
  "/api/v1/borrow/emi-affordability": "POST";
  "/api/v1/borrow/history": "GET";
  "/api/v1/borrow/improvement-plan": "POST";
  "/api/v1/borrow/latest": "GET";
  "/api/v1/health": "GET";
  "/api/v1/me": "DELETE" | "GET" | "PATCH";
  "/api/v1/me/delete/cancel": "POST";
  "/api/v1/me/entitlements": "GET";
  "/api/v1/me/export": "POST";
  "/api/v1/meta/client-config": "GET";
  "/api/v1/ml-demo/borrow": "POST";
  "/api/v1/ml-demo/scam": "POST";
  "/api/v1/plan/accounts": "GET" | "POST";
  "/api/v1/plan/budget": "GET" | "PUT";
  "/api/v1/plan/budget/history": "GET";
  "/api/v1/plan/calculators/insurance-gap": "POST";
  "/api/v1/plan/calculators/sip": "POST";
  "/api/v1/plan/calculators/sip/scenarios": "GET" | "POST";
  "/api/v1/plan/calculators/sip/scenarios/{scenario_id}": "DELETE";
  "/api/v1/plan/calculators/tax-compare": "POST";
  "/api/v1/plan/cash-flow": "GET";
  "/api/v1/plan/categories": "GET" | "POST";
  "/api/v1/plan/categories/{category_id}": "DELETE" | "PATCH";
  "/api/v1/plan/emergency-fund": "GET" | "PUT";
  "/api/v1/plan/goals": "GET" | "POST";
  "/api/v1/plan/goals/{goal_id}": "DELETE" | "PUT";
  "/api/v1/plan/health-score": "GET";
  "/api/v1/plan/health-score/insurance": "PUT";
  "/api/v1/plan/insights": "GET";
  "/api/v1/plan/merchant-rules": "GET";
  "/api/v1/plan/merchant-rules/{rule_id}": "DELETE";
  "/api/v1/plan/net-worth": "GET";
  "/api/v1/plan/net-worth/items": "POST";
  "/api/v1/plan/net-worth/items/{item_id}": "DELETE" | "PUT";
  "/api/v1/plan/net-worth/snapshots": "POST";
  "/api/v1/plan/reports/pdf": "GET";
  "/api/v1/plan/sms-consent": "DELETE" | "POST";
  "/api/v1/plan/sms-transactions": "DELETE" | "POST";
  "/api/v1/plan/sms/config": "GET";
  "/api/v1/plan/subscriptions/leaks": "GET";
  "/api/v1/plan/subscriptions/leaks/{leak_key}": "PUT";
  "/api/v1/plan/transactions": "GET" | "POST";
  "/api/v1/plan/transactions/{tx_id}": "DELETE" | "PATCH";
  "/api/v1/plan/upload-statement": "POST";
  "/api/v1/plan/upload-statement/file": "POST";
  "/api/v1/protect/audit-trail": "GET";
  "/api/v1/protect/check": "POST";
  "/api/v1/protect/check-upi-link": "POST";
  "/api/v1/protect/check/feedback": "POST";
  "/api/v1/protect/draft-complaint": "POST";
  "/api/v1/protect/recovery-cases": "GET" | "POST";
  "/api/v1/protect/recovery-cases/{case_id}": "GET" | "PATCH";
  "/api/v1/protect/recovery-cases/{case_id}/drafts": "POST";
  "/api/v1/protect/recovery-reminders": "GET";
  "/api/v1/protect/recovery-reminders/{reminder_id}/read": "POST";
  "/api/v1/protect/samples": "GET" | "POST";
  "/api/v1/protect/verified-contacts": "GET";
  "/api/v1/ready": "GET";
  "/api/v1/recurring/commitments": "GET" | "POST";
  "/api/v1/recurring/commitments/{commitment_id}": "DELETE" | "PATCH";
  "/api/v1/recurring/match": "POST";
  "/api/v1/recurring/notifications": "GET";
  "/api/v1/recurring/notifications/{notification_id}/read": "PATCH";
  "/api/v1/recurring/occurrences": "GET";
  "/api/v1/recurring/reminders": "GET";
  "/api/v1/recurring/reminders/email-enable": "POST";
  "/api/v1/recurring/suggestions": "GET";
  "/api/v1/recurring/sync": "POST";
  "/auth/capabilities": "GET";
  "/meta/client-config": "GET";
  "/ready": "GET";
}

export type OpenApiPath = keyof OpenApiPaths;

export type OpenApiSchemaName =
  | "AccountResponse"
  | "AssistantChatRequest"
  | "AssistantChatResponse"
  | "AssistantHealthResponse"
  | "AssistantLivenessResponse"
  | "AssistantReadinessResponse"
  | "AssistantStatusResponse"
  | "AuthCapabilitiesResponse"
  | "AuthMethodItem"
  | "AuthMethodsResponse"
  | "AuthTokenResponse"
  | "Body_upload_statement_file_api_v1_plan_upload_statement_file_post"
  | "BorrowAssessmentResponse"
  | "BudgetPlanItemResponse"
  | "BudgetPlanOverviewResponse"
  | "BudgetPlanUpsertRequest"
  | "ChatFeedbackRequest"
  | "CheckFeedbackRequest"
  | "CheckoutRequest"
  | "CheckoutResponse"
  | "Citation"
  | "ClientConfigResponse"
  | "CommitmentResponse"
  | "ConsentUpdateRequest"
  | "ConversationItemResponse"
  | "ConversationPurgeResponse"
  | "CreateAccountRequest"
  | "CreateCategoryRequest"
  | "CreateComplaintDraftRequest"
  | "CreateGoalRequest"
  | "CreateManualTransactionRequest"
  | "CreateNetWorthItemRequest"
  | "CreateRecoveryCaseRequest"
  | "CreateSnapshotRequest"
  | "DeclareCommitmentRequest"
  | "DeleteAccountResponse"
  | "DraftCardAction"
  | "DraftComplaintRequest"
  | "EmailVerifyConfirmRequest"
  | "EmailVerifyRequest"
  | "EmergencyFundResponse"
  | "EmiAffordabilityRequest"
  | "EmiAffordabilityResponse"
  | "EntitlementsResponse"
  | "FactorItem"
  | "FakeCompleteRequest"
  | "FloatPathStep"
  | "GenerateCaseDraftRequest"
  | "GoalItemOut"
  | "GoalsOverviewResponse"
  | "GoogleAuthRequest"
  | "HTTPValidationError"
  | "HealthInsuranceFlagRequest"
  | "HealthResponse"
  | "HealthScoreComponent"
  | "HealthScoreHistoryPoint"
  | "HealthScoreResponse"
  | "ImprovementPlanRequest"
  | "ImprovementPlanResponse"
  | "ImprovementStepOut"
  | "InsuranceGapRequest"
  | "InsuranceGapResponse"
  | "InvoiceItemResponse"
  | "KnowledgeAnswerResponse"
  | "KnowledgeQuestionRequest"
  | "LeakDecisionRequest"
  | "LoginRequest"
  | "LogoutRequest"
  | "MessageItemResponse"
  | "MessageResponse"
  | "NetWorthItemOut"
  | "NetWorthOverviewResponse"
  | "NetWorthSnapshotOut"
  | "NotificationResponse"
  | "OccurrenceResponse"
  | "OpenScreenAction"
  | "PasswordResetConfirmRequest"
  | "PasswordResetRequest"
  | "PhoneLinkRequest"
  | "PhoneOtpRequest"
  | "PhoneOtpVerifyRequest"
  | "ProfileResponse"
  | "ProfileUpdateRequest"
  | "PurgeConversationsRequest"
  | "ReadinessResponse"
  | "ReauthRequest"
  | "RecommendationItem"
  | "RefreshTokenRequest"
  | "RegimeBreakdownOut"
  | "RegisterRequest"
  | "RenameConversationRequest"
  | "RouteClass"
  | "SaveSipScenarioRequest"
  | "SavedSipScenarioResponse"
  | "ScamCheckRequest"
  | "ScamSampleSubmission"
  | "SetPasswordRequest"
  | "SipCalculatorRequest"
  | "SipProjectionResponse"
  | "SipScenarioOut"
  | "SmsBatchIngestRequest"
  | "SmsBatchIngestResponse"
  | "SmsConfigResponse"
  | "SmsConsentRequest"
  | "SmsConsentResponse"
  | "SmsPurgeResponse"
  | "SmsTransactionIn"
  | "StatementUploadSummary"
  | "SubscriptionLeakItem"
  | "SubscriptionLeaksResponse"
  | "SubscriptionResponse"
  | "SubsystemHealth"
  | "SyntheticBorrowDemoRequest"
  | "SyntheticScamDemoRequest"
  | "TaxCompareRequest"
  | "TaxComparisonResponse"
  | "UpdateCategoryRequest"
  | "UpdateCommitmentRequest"
  | "UpdateEmergencyFundRequest"
  | "UpdateGoalRequest"
  | "UpdateNetWorthItemRequest"
  | "UpdateRecoveryCaseRequest"
  | "UpdateTransactionRequest"
  | "UpiLinkCheckRequest"
  | "UpiLinkCheckResponse"
  | "UploadStatementRequest"
  | "UserProfileResponse"
  | "UserSessionItem"
  | "ValidationError"
  | "WhatIfComparisonOut"
  | "YearlySipRowOut";
