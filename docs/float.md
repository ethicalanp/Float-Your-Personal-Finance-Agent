# Float — Your Personal Finance Agent

**Plan. Protect. Borrow.**

> **Production goal:** Build a secure, scalable personal-finance product for many users across Next.js Web and React Native Mobile, backed by controlled FastAPI services.

---

## Why Name It Float?

In finance, Warren Buffett called **'Float'** the secret to building lasting wealth: having smart, low-cost capital on hand to stay protected today and seize opportunities tomorrow. Yet most people feel weighed down — drowning in spreadsheets, hidden loan terms, and financial stress. We built **Float** to change that. As your personal finance agent, Float helps you plan your cash flow, protect your downside, and borrow smarter — keeping your life effortlessly above water.

---

## Why Personal Finance Agent?

### The Problem

Imagine someone checking their bank account at the end of the month.

Their salary came in, but money seems to have disappeared. Some transactions are buried in SMS messages, some are sitting inside email notifications, some are only visible in a bank statement, and cash expenses may exist only in their memory. They know they are spending money, but they don't have a clear picture of where it is going, what is coming next, or whether they are likely to run short before the month ends. Everyone plans to build or use an expense tracker and some do, but very few work well consistently, help make plans, or offer a reliable Q&A system.

Then something worse happens.

They receive a message that looks like it came from their bank. It asks them to verify an account, click a link, or make an urgent payment. The message may be written in **English, Malayalam, or Manglish**. In that stressful moment, the user needs more than a simple *"this looks suspicious"* warning — they need to understand why it is suspicious and what they should do next.

In 2025, Kerala recorded around ₹814 crore to ₹818 crore in cyber financial fraud losses across roughly 42,000 to 47,601 complaints, peaking before dipping in 2026. There are multiple ways to detect spam and fraud, but Float introduces not only detection — it focuses on **protection**. Most people only figure out what to do *after* something happens, and by then the critical first-hour window runs out. Float helps users take rapid, structured action: preparing complaint/bank emails and giving verified numbers to call government cybercrime channels (`1930` / `cybercrime.gov.in`) so they don't lose time.

Later, when they consider taking a loan, another problem appears. They may want to know whether their current financial situation is healthy enough to borrow, but traditional financial decisions can feel like a black box. A score alone does not explain what is helping or hurting their financial readiness.

This is often caused by a **thin credit file** — a credit report that contains very little or no credit history, typically featuring only one to five active accounts (or none at all). Because credit bureaus like CIBIL or major international agencies need at least three to six months of active repayment data to calculate a reliable score, a thin file often leaves lenders unable to assess risk.

Today, these problems are handled separately — by checking bank apps, searching messages, reading statements, asking others for advice, and trying to make financial decisions manually. **The real problem is not a lack of financial data. It is the lack of a trusted system that can turn scattered financial information into understandable, timely, and responsible decisions.**

---

### The Solution — A Story

Float brings these experiences together into one secure platform built around three simple questions:

1. **Plan — *"Where is my money going, and what is likely to happen next?"***
   The system collects transactions from SMS, email (planned vision channel), uploaded statements, and manual entries. It validates, cleans, normalizes, and categorizes the information so the user gets a consistent financial picture instead of disconnected records. From that foundation, it explains spending patterns, calculates cash flow, and surfaces recurring bills, budgets, and goals.
2. **Protect — *"Is this message safe, and what should I do if it isn't?"***
   The system analyzes suspicious messages across English, Malayalam, and Manglish, identifies risk indicators, and explains the reasoning in simple language. If a user suspects a scam, it provides a structured first-hour recovery workflow, complaint email drafts, and verified contact information (`1930`, `cybercrime.gov.in`) while keeping the user in control.
3. **Borrow — *"Am I financially ready to borrow?"***
   The system uses financial information to provide an indicative, explainable readiness assessment. Instead of presenting a mysterious score, it highlights important contributing factors and suggests practical ways the user could improve their financial position.

The result is not an autonomous financial decision-maker. It is a **financial intelligence assistant** that helps people understand their situation, recognize risk, and make better-informed decisions — while keeping privacy, safety, explainability, and human control at the center.

---

## The Product Journey

```text
Scattered Data → Trusted Financial Picture → Insights → Protection → Readiness → Better Decisions
```

*Plan your money. Protect your money. Understand your readiness to borrow.*

---

## Transaction Ingestion Architecture

```text
Multiple sources → Raw Transaction → Validation → Normalization → Feature Engineering → Business / ML
```

- **SMS**
- **Email Extraction** *(included as a first-class ingestion channel alongside SMS, statement uploads, and manual entry)*
- **Statement Upload** (CSV, PDF, XLSX)
- **Manual Entry**

---

## Product Vision

Help people understand their money, protect themselves from financial scams, and assess financial readiness through useful, explainable, responsible AI.

---

## Core User Problems

### 1. Plan — *"Where is my money going?"*

**Problem**
- Financial transactions are fragmented across SMS, statements, and manual records.
- Users struggle to understand spending, cash flow, and upcoming shortfalls.
- Raw transaction data is difficult to turn into useful decisions.

**Solution**
- Collect transactions through multiple ingestion channels.
- Clean, validate, normalize, and categorize transactions.
- Generate cash-flow insights.
- Forecast month-end balance *(planned — see checklist below)*.
- Detect potential shortfalls early.
- Present insights in simple language.

### 2. Protect — *"Is this message a scam?"*

In 2025, Kerala recorded around ₹814 crore to ₹818 crore in cyber financial fraud losses across roughly 42,000 to 47,601 complaints, peaking before dipping in 2026.

**Problem**
- Scam messages can look legitimate.
- Users may receive suspicious messages in English, Malayalam, or Manglish.
- During the first hour after a suspected scam, users need clear next steps before effective time runs out.

**Solution**
- Detect suspicious/scam messages.
- Explain why a message is suspicious.
- Provide a structured first-hour recovery workflow.
- Use verified bank and government cybercrime contact information (`1930`, `https://cybercrime.gov.in`).
- Help draft reports or bank requests so users can act quickly.
- Never directly file complaints or freeze accounts on the user's behalf.

### 3. Borrow — *"Am I financially ready to borrow?"*

**Problem**
- Users may not understand their financial readiness.
- Credit-related model outputs can be opaque, especially for thin-file users with limited or no credit history.
- A prediction should not be presented as a lender's decision.

**Solution**
- Build an indicative credit-readiness/default-risk assessment.
- Use explainable ML.
- Highlight important contributing factors.
- Provide practical improvement suggestions.
- Clearly distinguish the product's assessment from an actual lending decision.

---
Build a modular system first, and introduce distributed infrastructure, queues, additional services, or other complexity only when the product actually requires it.
