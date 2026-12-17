export interface ApiErrorDetail {
  loc?: (string | number)[];
  msg?: string;
  type?: string;
  [key: string]: unknown;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    request_id?: string;
    feature?: string;
    limit?: number | boolean;
    usage?: number | boolean;
    resets_at?: string | null;
  };
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: ApiErrorDetail[];
  readonly requestId: string;
  readonly feature?: string;
  readonly limit?: number | boolean;
  readonly usage?: number | boolean;
  readonly resetsAt?: string | null;

  constructor(status: number, payload: Partial<ApiErrorPayload> | string) {
    if (typeof payload === "string") {
      super(payload);
      this.code = "UNKNOWN_ERROR";
      this.status = status;
      this.details = [];
      this.requestId = "";
      return;
    }

    const errorObj = payload.error;
    const msg = errorObj?.message || `API request failed with status ${status}`;
    super(msg);
    this.name = "ApiError";
    this.status = status;
    this.code = errorObj?.code || "HTTP_ERROR";
    this.details = errorObj?.details || [];
    this.requestId = errorObj?.request_id || "";
    this.feature = errorObj?.feature;
    this.limit = errorObj?.limit;
    this.usage = errorObj?.usage;
    this.resetsAt = errorObj?.resets_at;
  }
}
