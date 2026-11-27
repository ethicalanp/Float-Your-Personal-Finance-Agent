import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const webRoot = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(webRoot, "..", "..");

test("Protect page includes UPI/link checker and guided 1930 copyable summary draft", () => {
  const src = fs.readFileSync(path.join(webRoot, "app/protect/page.tsx"), "utf8");
  assert.match(src, /checkUpiLink/);
  assert.match(src, /upi-link-input/);
  assert.match(src, /guided-1930-builder/);
  assert.match(src, /unsure-amount-checkbox/);
  assert.match(src, /add-1930-tx-btn/);
  assert.match(src, /copy-1930-draft-btn/);
  assert.match(src, /protect-offline-banner/);
});

test("api-client exposes checkUpiLink", () => {
  const src = fs.readFileSync(path.join(repoRoot, "packages/api-client/src/client.ts"), "utf8");
  assert.ok(src.includes("checkUpiLink"));
});
