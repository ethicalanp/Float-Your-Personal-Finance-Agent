import { ApiError } from "@float/api-client";
import { formatINR, formatISTDate, getGreetingKey } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { I18N_META, getTranslation } from "@/lib/i18n";
import { isAllowedDeepLink, resolveApiBaseUrl } from "@/lib/security";

describe("INR formatting, IST dates, and i18n", () => {
  it("formats standard, lakh, crore, and masked INR amounts", () => {
    expect(formatINR(15000)).toContain("15,000");
    expect(formatINR(250000, { compact: true })).toBe("₹ 2.50 L");
    expect(formatINR(15000000, { compact: true })).toBe("₹ 1.50 Cr");
    expect(formatINR(50000, { hideAmount: true })).toBe("₹ •••••");
  });

  it("formats IST dates and greetings deterministically", () => {
    // 2026-11-28T03:00:00Z = 08:30 IST -> morning
    expect(getGreetingKey(new Date("2026-11-28T03:00:00Z"))).toBe("morning");
    // 2026-11-28T09:00:00Z = 14:30 IST -> afternoon
    expect(getGreetingKey(new Date("2026-11-28T09:00:00Z"))).toBe("afternoon");
    expect(formatISTDate("2026-11-28T09:00:00Z")).toContain("2026");
  });

  it("records native review metadata for ml and manglish", () => {
    expect(I18N_META.en.needsReview).toBe(false);
    expect(I18N_META.ml.needsReview).toBe(false);
    expect(I18N_META.ml.verified).toBe(true);
    expect(I18N_META.ml.reviewer).toBe("owner, native Malayalam speaker");
    expect(I18N_META.manglish.needsReview).toBe(false);
    expect(I18N_META.manglish.verified).toBe(true);
    expect(getTranslation("ml").tabs.home).toBe("ഹോം");
  });
});

describe("API error mapping and security guards", () => {
  it("maps 401, 403, 404, 413, 422, 429, 503, and 500 with request_id", () => {
    const mk = (status: number, code: string, message: string, request_id: string) =>
      new ApiError(status, { error: { code, message, request_id } });
    expect(mapApiError(mk(401, "UNAUTHORIZED", "Expired", "req-1")).isSessionExpired).toBe(true);
    expect(mapApiError(mk(403, "FORBIDDEN", "No consent", "req-2")).message).toContain("req-2");
    expect(mapApiError(mk(404, "NOT_FOUND", "Missing", "req-3")).title).toBe("Not found");
    expect(mapApiError(mk(413, "PAYLOAD_TOO_LARGE", "Big", "req-4")).title).toBe("File too large");
    expect(mapApiError(mk(422, "VALIDATION", "Bad email", "req-5")).title).toBe("Check your input");
    expect(mapApiError(mk(429, "RATE_LIMIT", "Wait 45s", "req-6")).retryAfterSec).toBe(45);
    expect(mapApiError(mk(503, "MAINTENANCE", "Maintenance", "req-7")).title).toContain("unavailable");
    expect(mapApiError(mk(500, "INTERNAL", "Boom", "req-8")).message).toContain("req-8");
  });

  it("enforces deep-link allowlist and dev-only cleartext HTTP", () => {
    expect(isAllowedDeepLink("float://home")).toBe(true);
    expect(isAllowedDeepLink("float://evil-exec")).toBe(false);
    expect(resolveApiBaseUrl(undefined, true, true)).toBe("http://10.0.2.2:8000");
    expect(() => resolveApiBaseUrl("http://api.example.com", false, true)).toThrow();
  });
});
