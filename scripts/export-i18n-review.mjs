import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const i18nPath = path.join(repoRoot, "apps", "mobile", "lib", "i18n.ts");

const i18nMod = await import(pathToFileURL(i18nPath).href);
const en = i18nMod.getTranslation("en");
const ml = i18nMod.getTranslation("ml");
const manglish = i18nMod.getTranslation("manglish");
const meta = i18nMod.I18N_META;

// Scam/recovery and money-warning screens first, then remaining screens
const SCREEN_ORDER = ["protect", "borrow", "chat", "plan", "home", "profile", "tabs", "greetings"];

function csvEscape(val) {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const rows = [["screen", "key", "language", "english", "current_text", "needs_review"].join(",")];

for (const screen of SCREEN_ORDER) {
  const enObj = en[screen];
  if (!enObj || typeof enObj !== "object") continue;
  for (const key of Object.keys(enObj)) {
    const enVal = enObj[key];
    if (typeof enVal !== "string") continue;
    for (const [lang, dict] of [
      ["ml", ml],
      ["manglish", manglish],
    ]) {
      if (!meta[lang]?.needsReview) continue;
      const curVal = dict[screen]?.[key] ?? "";
      rows.push(
        [screen, `${screen}.${key}`, lang, enVal, curVal, "true"].map(csvEscape).join(","),
      );
    }
  }
}

const dateStr = new Date().toISOString().slice(0, 10);
const outDir = path.join(repoRoot, "docs", "i18n");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `review-${dateStr}.csv`);
fs.writeFileSync(outFile, `${rows.join("\n")}\n`, "utf8");
console.log(`Exported ${rows.length - 1} needsReview strings to ${path.relative(repoRoot, outFile)}`);
