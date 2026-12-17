import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Billing components exist with accessible dialog, meters, and calm pricing copy", () => {
  const upgradeSheet = fs.readFileSync(path.join(process.cwd(), "components", "billing", "UpgradeSheet.tsx"), "utf-8");
  assert.ok(upgradeSheet.includes('role="dialog"'), "UpgradeSheet must have dialog role");
  assert.ok(upgradeSheet.includes('aria-modal="true"'), "UpgradeSheet must be aria-modal");
  assert.ok(upgradeSheet.includes("Escape"), "UpgradeSheet must support Esc to close");
  assert.ok(upgradeSheet.includes("₹999/year (about ₹83/month)"), "UpgradeSheet must show calm INR pricing");
  assert.ok(upgradeSheet.includes("Inclusive of all taxes"), "UpgradeSheet must include tax note");

  const usageMeter = fs.readFileSync(path.join(process.cwd(), "components", "billing", "UsageMeter.tsx"), "utf-8");
  assert.ok(usageMeter.includes("used"), "UsageMeter must render X of Y used");

  const planBadge = fs.readFileSync(path.join(process.cwd(), "components", "billing", "PlanBadge.tsx"), "utf-8");
  assert.ok(planBadge.includes("Premium") && planBadge.includes("Free"), "PlanBadge must display Free/Premium");

  const gate = fs.readFileSync(path.join(process.cwd(), "components", "billing", "PremiumGate.tsx"), "utf-8");
  assert.ok(gate.includes("openUpgradeSheet"), "PremiumGate must open UpgradeSheet");
});

test("Gated touchpoints & Profile Settings Subscription section are wired", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "app", "home", "page.tsx"), "utf-8");
  const goals = fs.readFileSync(path.join(process.cwd(), "app", "plan", "goals", "page.tsx"), "utf-8");
  const recurring = fs.readFileSync(path.join(process.cwd(), "app", "plan", "recurring", "page.tsx"), "utf-8");
  const calcs = fs.readFileSync(path.join(process.cwd(), "app", "plan", "calculators", "page.tsx"), "utf-8");
  const chat = fs.readFileSync(path.join(process.cwd(), "app", "chat", "page.tsx"), "utf-8");
  const settings = fs.readFileSync(path.join(process.cwd(), "app", "profile", "settings", "page.tsx"), "utf-8");

  assert.ok(home.includes("handlePlanLimitError") && home.includes("UsageMeter"));
  assert.ok(goals.includes("handlePlanLimitError") && goals.includes("UsageMeter"));
  assert.ok(recurring.includes("handlePlanLimitError") && recurring.includes("PremiumGate"));
  assert.ok(calcs.includes("handlePlanLimitError") && calcs.includes("saveSipScenario"));
  assert.ok(chat.includes("plan_limit_reached"));
  assert.ok(settings.includes("SubscriptionSection"));
});
