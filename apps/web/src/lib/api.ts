const USE_GATEWAY = process.env.NEXT_PUBLIC_USE_GATEWAY === "true";

export const APP_HOST = process.env.NEXT_PUBLIC_APP_HOST || "logistics.uyol.app";
export const TRACK_HOST = process.env.NEXT_PUBLIC_TRACK_HOST || "track.uyol.app";
export const ADMIN_API_BASE = process.env.NEXT_PUBLIC_ADMIN_API_URL || (USE_GATEWAY ? "/svc/admin" : "http://127.0.0.1:8000");
export const API_BASE = process.env.NEXT_PUBLIC_LOGISTICS_API_URL || (USE_GATEWAY ? "/svc/logistics" : "http://127.0.0.1:8001");
export const TASKS_API_BASE = process.env.NEXT_PUBLIC_TASKS_API_URL || (USE_GATEWAY ? "/svc/tasks" : "http://127.0.0.1:8002");
export const FINANCE_API_BASE = process.env.NEXT_PUBLIC_FINANCE_API_URL || (USE_GATEWAY ? "/svc/finance" : "http://127.0.0.1:8003");
export const HR_API_BASE = process.env.NEXT_PUBLIC_HR_API_URL || (USE_GATEWAY ? "/svc/hr" : "http://127.0.0.1:8004");
export const CRM_API_BASE = process.env.NEXT_PUBLIC_CRM_API_URL || (USE_GATEWAY ? "/svc/crm" : "http://127.0.0.1:8005");
export const LEGAL_API_BASE = process.env.NEXT_PUBLIC_LEGAL_API_URL || (USE_GATEWAY ? "/svc/legal" : "http://127.0.0.1:8006");
export const ANALYTICS_API_BASE = process.env.NEXT_PUBLIC_ANALYTICS_API_URL || (USE_GATEWAY ? "/svc/analytics" : "http://127.0.0.1:8007");
export const EMAIL_API_BASE = process.env.NEXT_PUBLIC_EMAIL_API_URL || (USE_GATEWAY ? "/svc/email" : "http://127.0.0.1:8008");
// Unified Logistika microservice (01-logistics :8001) serves both /api/v1/logistics/* and /api/v1/road/*
export const ROAD_API_BASE = API_BASE;
export const WEBPAGE_API_BASE = process.env.NEXT_PUBLIC_WEBPAGE_API_URL || (USE_GATEWAY ? "/svc/webpage" : "http://127.0.0.1:8010");
export const DOCUMENTS_API_BASE = process.env.NEXT_PUBLIC_DOCUMENTS_API_URL || (USE_GATEWAY ? "/svc/documents" : "http://127.0.0.1:8012");
export const TELEGRAM_API_BASE = process.env.NEXT_PUBLIC_TELEGRAM_API_URL || (USE_GATEWAY ? "/svc/telegram" : "http://127.0.0.1:8013");
export const TRACKING_API_BASE = process.env.NEXT_PUBLIC_TRACKING_API_URL || (USE_GATEWAY ? "/svc/tracking" : "http://127.0.0.1:8014");
export const STUDIO_API_BASE = process.env.NEXT_PUBLIC_STUDIO_API_URL || (USE_GATEWAY ? "/svc/studio" : "http://127.0.0.1:8015");
export const UPDATE_API_BASE = process.env.NEXT_PUBLIC_UPDATE_API_URL || (USE_GATEWAY ? "/svc/update" : "http://127.0.0.1:8016");

export const AUTH_TOKEN_KEY = "uyol_auth_token";
export const ACTIVE_COMPANY_KEY = "uyol_active_company_id";

export function getActiveCompanyId(): string {
  if (typeof window === "undefined") return "ALL";
  return window.localStorage.getItem(ACTIVE_COMPANY_KEY) || "ALL";
}

export function setActiveCompanyIdStorage(companyId: string) {
  if (typeof window === "undefined") return;
  const val = (companyId || "ALL").trim() || "ALL";
  window.localStorage.setItem(ACTIVE_COMPANY_KEY, val);
}

export function getAuthToken(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(AUTH_TOKEN_KEY) || "";
}

export function setAuthToken(token: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AUTH_TOKEN_KEY, token);
}

export function clearAuthToken() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(AUTH_TOKEN_KEY);
}

function resolveApiUrl(path: string): string {
  if (path.startsWith("http")) return path;
  if (
    path.startsWith("/api/v1/admin") ||
    path.startsWith("/api/v1/auth") ||
    path.startsWith("/api/v1/notifications") ||
    path.startsWith("/api/v1/public/landing")
  )
    return `${ADMIN_API_BASE}${path}`;
  if (path.startsWith("/api/v1/tasks")) return `${TASKS_API_BASE}${path}`;
  if (path.startsWith("/api/v1/finance")) return `${FINANCE_API_BASE}${path}`;
  if (path.startsWith("/api/v1/hr")) return `${HR_API_BASE}${path}`;
  if (path.startsWith("/api/v1/crm")) return `${CRM_API_BASE}${path}`;
  if (path.startsWith("/api/v1/legal")) return `${LEGAL_API_BASE}${path}`;
  if (path.startsWith("/api/v1/analytics")) return `${ANALYTICS_API_BASE}${path}`;
  if (path.startsWith("/api/v1/email")) return `${EMAIL_API_BASE}${path}`;
  if (path.startsWith("/api/v1/road")) return `${ROAD_API_BASE}${path}`;
  if (path.startsWith("/api/v1/webpage")) return `${WEBPAGE_API_BASE}${path}`;
  if (path.startsWith("/api/v1/documents")) return `${DOCUMENTS_API_BASE}${path}`;
  if (path.startsWith("/api/v1/telegram")) return `${TELEGRAM_API_BASE}${path}`;
  if (path.startsWith("/api/v1/tracking")) return `${TRACKING_API_BASE}${path}`;
  if (path.startsWith("/api/v1/studio")) return `${STUDIO_API_BASE}${path}`;
  if (path.startsWith("/api/v1/update/")) {
    return `${UPDATE_API_BASE}/api/v1/${path.slice("/api/v1/update/".length)}`;
  }
  return `${API_BASE}${path}`;
}

/** Resolves a document download/preview URL from 12-documents with auth token for <img>/<audio>/<a> tags. */
export function resolveDocumentMediaUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return "";
  let base = pathOrUrl;
  if (pathOrUrl.startsWith("/svc/documents/")) {
    base = `${DOCUMENTS_API_BASE}${pathOrUrl.slice("/svc/documents".length)}`;
  } else if (pathOrUrl.startsWith("/api/v1/documents")) {
    base = `${DOCUMENTS_API_BASE}${pathOrUrl}`;
  }
  const tok = getAuthToken();
  if (!tok) return base;
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}token=${encodeURIComponent(tok)}`;
}

export async function apiFetch<T = any>(path: string, init?: RequestInit): Promise<T> {
  const url = resolveApiUrl(path);
  const token = getAuthToken();
  const activeCompanyId = getActiveCompanyId();
  const companyHeader: Record<string, string> =
    activeCompanyId && activeCompanyId !== "ALL" ? { "X-Company-Id": activeCompanyId } : {};
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...companyHeader,
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let detail: any = `HTTP ${res.status}`;
    let errJson: any = null;
    try {
      errJson = await res.json();
      detail = errJson.detail?.message || errJson.detail?.detail || errJson.detail || JSON.stringify(errJson);
    } catch {
      // ignore
    }
    const errCode = errJson?.code || errJson?.detail?.code;
    if (res.status === 403 && errCode === "SERVICE_LICENSE_EXPIRED_OR_DISABLED") {
      const msg =
        errJson?.detail ||
        errJson?.detail?.detail ||
        "Bu servis üçün biznesinizin aktiv giriş icazəsi yoxdur və ya 1 aylıq müddəti bitib.";
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("uyol:license-blocked", {
            detail: {
              service: errJson?.service || errJson?.detail?.service || "",
              expiresAt: errJson?.expiresAt || errJson?.detail?.expiresAt || null,
              message: msg,
            },
          })
        );
      }
      throw new Error(msg);
    }
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return res.json();
}

export async function financeFetch<T = any>(
  path: string,
  role: string = "finance_admin",
  init?: RequestInit
): Promise<T> {
  const actorName =
    role === "operations_manager"
      ? "Kamran Vəliyev"
      : role === "accountant"
        ? "Aynurə Kərimova"
        : "Elşən Məmmədov";
  return apiFetch<T>(path, {
    ...init,
    headers: {
      "X-User-Role": role,
      // HTTP headers MUST be pure ISO-8859-1 ASCII; backend rbac.py decodes via unquote()
      "X-User-Name": encodeURIComponent(actorName),
      ...(init?.headers || {}),
    },
  });
}

export function downloadApiFile(path: string) {
  window.open(resolveApiUrl(path), "_blank");
}

export async function apiFetchBlob(path: string, init?: RequestInit): Promise<Blob> {
  const url = resolveApiUrl(path);
  const token = getAuthToken();
  const activeCompanyId = getActiveCompanyId();
  const companyHeader: Record<string, string> =
    activeCompanyId && activeCompanyId !== "ALL" ? { "X-Company-Id": activeCompanyId } : {};
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...companyHeader,
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      msg = errJson.detail?.message || errJson.detail?.detail || errJson.detail || msg;
    } catch {
      // ignore
    }
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return res.blob();
}

/** Fire-and-forget authenticated client-side audit tracker (table views, page views, exports). */
export function trackAuditEvent(payload: {
  action?: "TABLE_VIEW" | "PAGE_VIEW" | "VIEW" | "EXPORT" | "PRINT";
  source_service?: string;
  entity_type: string;
  entity_ref?: string;
  summary?: string;
  path?: string;
  details?: Record<string, any>;
}) {
  if (typeof window === "undefined") return;
  const token = getAuthToken();
  if (!token) return;
  fetch(resolveApiUrl("/api/v1/admin/logs/track"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Non-blocking audit ping
  });
}
