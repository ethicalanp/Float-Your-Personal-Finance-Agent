import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(__dirname, "..");

const i18nSrc = fs.readFileSync(path.join(mobileRoot, "lib", "i18n.ts"), "utf8");
const hasSpreadFallback = /\.\.\.EN\./.test(i18nSrc);

const screens = [
  "app/(tabs)/home.tsx",
  "app/(tabs)/plan.tsx",
  "app/(tabs)/chat.tsx",
  "app/(tabs)/protect.tsx",
  "app/(tabs)/borrow.tsx",
  "app/profile.tsx",
];

const hardcodedHits = [];
const checks = [
  { file: "app/(tabs)/home.tsx", patterns: ['"Quick Actions"', '"Due soon"', '"Money Weather"', '"Float Path"'] },
  { file: "app/(tabs)/plan.tsx", patterns: ['"Planning tools"', '"No budget plan saved yet"'] },
  { file: "app/(tabs)/chat.tsx", patterns: ['"Suggested prompts"', '"Calm guidance on your INR budget'] },
  { file: "app/(tabs)/protect.tsx", patterns: ['"Check Message, UPI ID, or Link"', '"Emergency Helpline: 1930"'] },
  { file: "app/(tabs)/borrow.tsx", patterns: ['"Borrowing tools"'] },
  { file: "app/profile.tsx", patterns: ['<SectionTitle>Subscription &amp; Usage</SectionTitle>', 'label="Done"'] },
];

for (const { file, patterns } of checks) {
  const src = fs.readFileSync(path.join(mobileRoot, file), "utf8");
  for (const pat of patterns) {
    if (src.includes(pat)) {
      hardcodedHits.push(`${file}: ${pat}`);
    }
  }
}

if (hasSpreadFallback || hardcodedHits.length > 0) {
  console.error("i18n gaps found:");
  if (hasSpreadFallback) console.error("  - lib/i18n.ts still uses `...EN.` spread fallback in ML/MANGLISH");
  for (const hit of hardcodedHits) console.error(`  - Hardcoded English string in ${hit}`);
  process.exit(1);
}

console.log(`i18n check passed across ${screens.length} screens with zero ...EN spread fallbacks.`);
