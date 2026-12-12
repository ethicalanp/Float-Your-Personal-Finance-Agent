export function sanitizeHref(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeAssistantDisplayText(text: string): string {
  return text
    .replace(/\(\s*status\s*=\s*not_configured[^)]*\)/gi, "")
    .replace(/\bnot_configured\b/gi, "not set up yet")
    .replace(/\bno_data\b/gi, "not available yet")
    .replace(/\binsufficient_data\b/gi, "not enough data yet")
    .replace(/\b(?:tool_error|degraded_fallback)\b/gi, "temporarily unavailable")
    .replace(/[^\S\n]{2,}/g, " ")
    .trim();
}
