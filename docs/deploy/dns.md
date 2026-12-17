# DNS & Email Authentication Records (`<DOMAIN>`)

Keep `<DOMAIN>` in registrar records and server `.env` only (never hardcoded in application code).

## 1. Registrar DNS Records (Beta)

| Type | Host / Name | Value | TTL | Notes |
|---|---|---|---|---|
| `A` | `@` | `<ELASTIC_IP>` | `600` | Bare domain -> Caddy 301 redirect to `https://app.<DOMAIN>` |
| `A` | `app` | `<ELASTIC_IP>` | `600` | Web frontend (`{$FLOAT_WEB_DOMAIN}`) |
| `A` | `api` | `<ELASTIC_IP>` | `600` | FastAPI backend (`{$FLOAT_API_DOMAIN}`) |
| `CNAME` | `www` | `app.<DOMAIN>` | `600` | Redirects `www.<DOMAIN>` -> `https://app.<DOMAIN>` |
| `CAA` *(optional)* | `@` | `0 issue "letsencrypt.org"` | `3600` | Restricts certificate issuance to Let's Encrypt |

## 2. Verify Propagation (`nslookup`)
```bash
nslookup app.<DOMAIN> 8.8.8.8
nslookup api.<DOMAIN> 8.8.8.8
nslookup www.<DOMAIN> 8.8.8.8
```
All three must resolve to `<ELASTIC_IP>` before starting Caddy ACME TLS issuance.

## 3. Future Email Provider Records (Placeholders Only)
Add these when enabling transactional email (`SES` / `Resend` / `Postmark`):

| Type | Host / Name | Value |
|---|---|---|
| `TXT` (SPF) | `@` | `v=spf1 include:<EMAIL_PROVIDER_SPF> ~all` |
| `CNAME` / `TXT` (DKIM) | `<SELECTOR>._domainkey` | `<PROVIDER_DKIM_RECORD>` |
| `TXT` (DMARC) | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@<DOMAIN>` |
