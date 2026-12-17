import fs from "node:fs";
import path from "node:path";
import { getTranslation, I18N_META } from "@/lib/i18n";

const SECTIONS = [
  "tabs",
  "greetings",
  "home",
  "chat",
  "profile",
  "plan",
  "protect",
  "borrow",
  "common",
  "updateGate",
  "verifyEmail",
  "phoneAuth",
  "consent",
  "sms",
] as const;

describe("Mobile Malayalam & Manglish i18n coverage", () => {
  it("marks ml and manglish as reviewed and verified by native Malayalam speaker", () => {
    expect(I18N_META.ml).toEqual({
      needsReview: false,
      verified: true,
      reviewer: "owner, native Malayalam speaker",
      reviewedAt: "2026-12-05",
    });
    expect(I18N_META.manglish).toEqual({
      needsReview: false,
      verified: true,
      reviewer: "owner, native Malayalam speaker",
      reviewedAt: "2026-12-05",
    });
  });

  it("provides every EN key in ML and MANGLISH without ...EN spread fallbacks", () => {
    const en = getTranslation("en");
    const ml = getTranslation("ml");
    const manglish = getTranslation("manglish");

    for (const section of SECTIONS) {
      const enObj = en[section] as Record<string, string>;
      const mlObj = ml[section] as Record<string, string>;
      const mgObj = manglish[section] as Record<string, string>;
      for (const key of Object.keys(enObj)) {
        expect(typeof mlObj[key]).toBe("string");
        expect(mlObj[key].trim().length).toBeGreaterThan(0);
        expect(typeof mgObj[key]).toBe("string");
        expect(mgObj[key].trim().length).toBeGreaterThan(0);
      }
    }

    const i18nSrc = fs.readFileSync(path.resolve(__dirname, "../lib/i18n.ts"), "utf8");
    expect(i18nSrc).not.toMatch(/\.\.\.EN\b/);
  });

  it("uses translated dictionary keys instead of hardcoded English section titles on main screens", () => {
    const mobileRoot = path.resolve(__dirname, "..");
    const checks: { file: string; forbidden: string[] }[] = [
      { file: "app/(tabs)/home.tsx", forbidden: ['"Quick Actions"', '"Due soon"', '"Money Weather"', '"Float Path"'] },
      { file: "app/(tabs)/plan.tsx", forbidden: ['"Planning tools"', '"No budget plan saved yet"'] },
      { file: "app/(tabs)/chat.tsx", forbidden: ['"Suggested prompts"'] },
      { file: "app/(tabs)/protect.tsx", forbidden: ['"Check Message, UPI ID, or Link"', '"Emergency Helpline: 1930"'] },
      { file: "app/(tabs)/borrow.tsx", forbidden: ['"Borrowing tools"'] },
      { file: "app/profile.tsx", forbidden: ["<SectionTitle>Subscription &amp; Usage</SectionTitle>"] },
    ];
    for (const { file, forbidden } of checks) {
      const src = fs.readFileSync(path.join(mobileRoot, file), "utf8");
      for (const str of forbidden) {
        expect(src).not.toContain(str);
      }
    }
  });
});
