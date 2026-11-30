import { ApiError } from "@float/api-client";

export interface FriendlyError {
  title: string;
  message: string;
  requestId?: string;
  retryAfterSec?: number;
  isSessionExpired?: boolean;
}

export function mapApiError(err: unknown): FriendlyError {
  if (err instanceof ApiError) {
    const rid = err.requestId || undefined;
    const suffix = rid ? ` (Ref: ${rid})` : "";
    switch (err.status) {
      case 401:
        return {
          title: "Session expired",
          message: `Please sign in again. Any unsent draft has been kept.${suffix}`,
          requestId: rid,
          isSessionExpired: true,
        };
      case 403:
        return {
          title: "Permission needed",
          message: `${err.message || "You do not have access to this action."}${suffix}`,
          requestId: rid,
        };
      case 404:
        return {
          title: "Not found",
          message: `The requested item could not be found.${suffix}`,
          requestId: rid,
        };
      case 413:
        return {
          title: "File too large",
          message: `Please upload a statement under 10 MB.${suffix}`,
          requestId: rid,
        };
      case 422:
        return {
          title: "Check your input",
          message: `${err.message || "Some fields need attention."}${suffix}`,
          requestId: rid,
        };
      case 429: {
        const retryMatch = /\b(\d+)\s*s/i.exec(err.message || "");
        const retryAfterSec = retryMatch ? Number(retryMatch[1]) : 30;
        return {
          title: "Slow down",
          message: `Too many requests. Please retry in ${retryAfterSec}s.${suffix}`,
          requestId: rid,
          retryAfterSec,
        };
      }
      case 503:
        return {
          title: "Service temporarily unavailable",
          message: `${err.message || "Float is undergoing brief maintenance or a provider is disabled."}${suffix}`,
          requestId: rid,
        };
      default:
        if (err.status >= 500) {
          return {
            title: "Server error",
            message: `Something went wrong on our side. Please try again.${suffix}`,
            requestId: rid,
          };
        }
        return {
          title: "Request failed",
          message: `${err.message || "Please try again."}${suffix}`,
          requestId: rid,
        };
    }
  }

  const msg = err instanceof Error ? err.message : "";
  if (/network|fetch|timed?\s*out|abort/i.test(msg)) {
    return {
      title: "Connection issue",
      message: "You appear to be offline or the server is unreachable.",
    };
  }
  return {
    title: "Unexpected error",
    message: "Something went wrong. Please try again.",
  };
}
