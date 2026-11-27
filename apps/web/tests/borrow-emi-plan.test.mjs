import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const webRoot = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(webRoot, "..", "..");

test("Borrow page includes EMI affordability and what-if improvement plan with indicative wording", () => {
  const src = fs.readFileSync(path.join(webRoot, "app/borrow/page.tsx"), "utf8");
  assert.match(src, /checkEmiAffordability/);
  assert.match(src, /getImprovementPlan/);
  assert.match(src, /emi-check-btn/);
  assert.match(src, /improvement-plan-btn/);
  assert.match(src, /Not a lender rule or approval guarantee/);
});

test("api-client exposes borrow EMI affordability and improvement plan methods", () => {
  const src = fs.readFileSync(path.join(repoRoot, "packages/api-client/src/client.ts"), "utf8");
  assert.ok(src.includes("checkEmiAffordability"));
  assert.ok(src.includes("getImprovementPlan"));
});
