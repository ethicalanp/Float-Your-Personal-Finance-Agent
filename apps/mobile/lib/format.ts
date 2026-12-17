export function formatINR(
  amount: number | null | undefined,
  opts: { compact?: boolean; hideAmount?: boolean } = {},
): string {
  if (opts.hideAmount) {
    return "₹ •••••";
  }
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return "₹ 0";
  }
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";

  if (opts.compact) {
    if (abs >= 10_000_000) {
      return `${sign}₹ ${(abs / 10_000_000).toFixed(2)} Cr`;
    }
    if (abs >= 100_000) {
      return `${sign}₹ ${(abs / 100_000).toFixed(2)} L`;
    }
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatISTDate(
  date: Date | string | number,
  style: "short" | "medium" = "medium",
): string {
  const d = typeof date === "string" || typeof date === "number" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "Invalid Date";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: style === "short" ? "2-digit" : "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

export function getISTHour(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).formatToParts(date);
  const hourStr = parts.find((p) => p.type === "hour")?.value ?? "12";
  const h = Number(hourStr);
  return Number.isNaN(h) ? 12 : h % 24;
}

export function getGreetingKey(date: Date = new Date()): "morning" | "afternoon" | "evening" {
  const h = getISTHour(date);
  if (h < 12) return "morning";
  if (h < 17) return "afternoon";
  return "evening";
}
