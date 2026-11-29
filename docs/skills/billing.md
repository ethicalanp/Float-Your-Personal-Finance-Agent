# Billing, Entitlements & Payment Rules

## Core Principles
- **INR paise precision**: All prices (`price_paise`, `price_paid_paise`) are stored as integers in paise (₹999 = `99900` paise). Never store or compute money in floats.
- **IST boundaries**: Subscription expiry, daily chat quotas, and monthly upload quotas are evaluated in `Asia/Kolkata` (IST, UTC+05:30).
- **Gateway disabled by default**: Payment gateway integration is coded behind config flags (`PFA_PAYMENT_PROVIDER`, `PFA_RAZORPAY_*`). Never store card numbers, CVVs, or raw payment payloads in our database or logs.
- **Safety features are never gated**: Scam checks, UPI/link checks, 1930 cybercrime flow, official helplines, data export, and account deletion are ALWAYS accessible regardless of plan or quota.

## Plans & Entitlements
- Seeded plan: `premium_annual` (`99900` paise, `365` days, `tax_inclusive=True`, `version=1`).
- Versioned limits config defines `free` vs `premium_annual` quotas:
  - Uploads / month: `3` → `30`
  - Float.ai messages / day: `20` → `200`
  - History window (months): `3` → `24`
  - Goals: `3` → `50`
  - Recurring commitments: `10` → `100`
  - Saved SIP scenarios: `3` → `50`
  - Premium-only booleans: PDF reports, leak alerts, email reminders.
- **Upgrade & Downgrade**:
  - Upgrade takes effect immediately when payment completes/activates.
  - Downgrade / expiry keeps existing user data readable and only blocks creating new items above the free-tier limit.
- **Quota enforcement**:
  - Usage counters use atomic PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` with `(user_id, feature_key, period_key)` uniqueness.
  - Limit violations return HTTP `403` with `code` = `plan_limit_reached` or `premium_required`, plus `feature`, `limit`, `usage`, and `resets_at`.

## Payment Providers & Security
- **Fake provider**: Allowed ONLY when `ENV=local` or `PFA_APP_ENV=test`. The app refuses to start in `production` if `PFA_PAYMENT_PROVIDER=fake`, and any fake completion route is not registered outside local/test.
- **Razorpay adapter**: Creates orders, returns hosted-checkout payload, verifies webhook HMAC-SHA256 signatures with constant-time comparison (`hmac.compare_digest`), and fails closed if secrets are missing.
- **Webhooks**: Verified by signature, idempotent by `provider_event_id`, out-of-order tolerant, and replay-safe (`payment_events` stores `provider_event_id`, `event_type`, `payload_hash`, `processed_at`).
- **No auto-renew in v1**: `POST /api/v1/billing/cancel` sets `cancel_at_period_end=True` and prevents renewal; reminders are scheduled at 14, 7, and 1 days before `period_end`, and expiry downgrades via the scheduler.
- **Audit & privacy**: Audit subscription state changes; never log card data or raw webhook payloads; cross-user resource lookups return `404`.
