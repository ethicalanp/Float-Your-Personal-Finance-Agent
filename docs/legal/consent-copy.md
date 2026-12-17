# Float In-App Consent Copy (Draft)

> [!CAUTION]
> **Draft for Review by a Qualified Lawyer — Not Legal Advice.** All consent wording, version tags, and DPDP Act 2023 compliance claims marked `[UNVERIFIED — LAWYER REVIEW REQUIRED]` must be reviewed by counsel. Malayalam and Manglish strings are marked `needsReview: true`.

## 1. Consent Inventory (Verified Against Code)
From `apps/api/app/models/enums.py` (`ConsentType`) and `apps/mobile/app/`:
1. **Account & Age Consent (`terms`, `privacy`, `age_18_plus`)** — collected at signup/consent (`consent_version: "2026.1"` / `"v1.0"`).
2. **AI Data Processing Consent (`ai_data_processing`)** — collected in `apps/mobile/app/consent.tsx` (`consent_version: "2026.1"`) and web `/consent`.
3. **Automatic SMS Tracking Consent (`sms_tracking`)** — collected in `apps/mobile/app/sms-consent.tsx` (`POST /api/v1/plan/sms-consent`, `consent_version: "v1"`).
4. **Behavioral Analytics Consent:** **None** — Float has no third-party behavioral analytics SDK in web or mobile.

---

## 2. Account & Age Consent (`terms`, `privacy`, `age_18_plus`, `v1.0` / `2026.1`)
- **en (matches app behavior):**
  > "I confirm I am 18 years or older, and I agree to Float's Terms of Service and Privacy Notice. I consent to Float storing my account profile and financial planning entries in India (AWS Mumbai) to provide budgeting, scam-protection, and borrowing-readiness tools."
- **ml (`needsReview: true`):**
  > "എനിക്ക് 18 വയസ്സിന് മുകളിലാണെന്ന് സ്ഥിരീകരിക്കുന്നു. Float-ന്റെ Terms of Service, Privacy Notice എന്നിവ ഞാൻ അംഗീകരിക്കുന്നു. ബജറ്റ്, തട്ടിപ്പ് സുരക്ഷ, ലോൺ തയ്യാറെടുപ്പ് ടൂളുകൾ നൽകുന്നതിനായി എന്റെ വിവരങ്ങൾ ഇന്ത്യയിൽ (AWS Mumbai) സൂക്ഷിക്കുന്നതിന് ഞാൻ സമ്മതിക്കുന്നു."
- **manglish (`needsReview: true`):**
  > "Enikku 18 vayasinu mukalilanennu confirm cheyyunnu. Float-nte Terms of Service-um Privacy Notice-um njan angeekarikkunnu. Budget, scam protection, borrow readiness tools tharunnathinu ente details India-yil (AWS Mumbai) store cheyyan njan sammathikkunnu."

---

## 3. AI Data Processing Consent (`ai_data_processing`, `2026.1`)
Verified against `apps/mobile/app/consent.tsx` (lines 36–39):
- **en (current in code):**
  > "Under the DPDP Act 2023, Float asks your permission before analyzing questions with Float.ai. PII is masked before any external model call."
- **ml (`needsReview: true`):**
  > "DPDP Act 2023 പ്രകാരം, Float.ai വഴി നിങ്ങളുടെ ചോദ്യങ്ങൾ വിശകലനം ചെയ്യുന്നതിന് മുമ്പ് Float നിങ്ങളുടെ അനുമതി തേടുന്നു. ഏതൊരു ബാഹ്യ AI മോഡലിലേക്കും അയയ്ക്കുന്നതിന് മുമ്പ് വ്യക്തിഗത വിവരങ്ങൾ (PII) മറയ്ക്കുന്നതാണ് (masking). നിങ്ങൾക്ക് എപ്പോൾ വേണമെങ്കിലും ഈ അനുമതി പിൻവലിക്കാം."
- **manglish (`needsReview: true`):**
  > "DPDP Act 2023 prakaram, Float.ai vazhi ningalude chodyangal analyze cheyyunnathinu munpu Float ningalude permission chodikkunnu. External AI model-ilekku ayakkunnathinu munpu personal info (PII) mask cheyyum. Epol venamenkilum ithu revoke cheyyam."

---

## 4. Automatic SMS Tracking Consent (`sms_tracking`, `v1`, Android Only)
Verified against `apps/mobile/app/sms-consent.tsx` (lines 84–112):
- **en (current in code):**
  - **What Float reads:** "Only bank, card, and UPI transaction alerts from verified sender headers. Parsed locally on your phone into structured amounts, date, and merchant."
  - **What Float NEVER reads or uploads:** "OTPs, PINs, CVVs, personal chats, and promotional SMS are dropped natively before leaving Android. Raw SMS text is never logged or uploaded. You can pause, exclude senders, or delete all SMS data anytime in Settings."
  - **How to stop or delete:** "Turn off Auto-tracking anytime in Profile → Settings to stop scanning and disable real-time capture immediately. Tap 'Delete my SMS data' or 'Withdraw SMS Consent' in Settings to purge all SMS transactions and revoke consent."
- **ml (`needsReview: true`):**
  > "ബാങ്ക്, കാർഡ്, UPI ഇടപാട് സന്ദേശങ്ങൾ മാത്രമേ ഫോണിൽ വെച്ച് വേർതിരിച്ചെടുക്കൂ (തുക, തീയതി, വ്യാപാരി). OTP, PIN, CVV, വ്യക്തിഗത ചാറ്റുകൾ, പരസ്യ SMS എന്നിവ ഒരിക്കലും വായിക്കുകയോ അപ്‌ലോഡ് ചെയ്യുകയോ ചെയ്യില്ല. Settings വഴി എപ്പോൾ വേണമെങ്കിലും ഇത് നിർത്താനും SMS വിവരങ്ങൾ ഡിലീറ്റ് ചെയ്യാനും കഴിയും."
- **manglish (`needsReview: true`):**
  > "Verified bank, card, UPI transaction alerts mathrame phone-il thanne parse cheyyoo (amount, date, merchant). OTP, PIN, CVV, personal chats, promo SMS enniva orikkalum read cheyyukayo upload cheyyukayo illa. Settings vazhi eppol venamenkilum stop cheyyam, ella SMS data-yum delete cheyyam."
