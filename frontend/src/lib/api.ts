const API_BASE = "/api/v1";

export interface User {
  id: string;
  email: string;
  name: string;
  locale: string;
  is_email_verified: boolean;
  is_superadmin?: boolean;
  /** false = konto założone przez Google, hasła nikt nie zna (można je ustawić w Ustawieniach) */
  has_password?: boolean;
  google_linked?: boolean;
  /** false = trzeba zaakceptować (aktualną wersję) Regulaminu — ekran w AppShell */
  terms_accepted?: boolean;
  /** ostatnio zaakceptowana wersja Regulaminu (null = nigdy) */
  terms_version?: string | null;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

/** Ile minut do ponownej próby po 429 (backend zwraca retry_after w sekundach) */
export function retryMinutes(err: unknown): number {
  const d = err instanceof ApiError ? (err.detail as { retry_after?: number } | null) : null;
  const s = d && typeof d === "object" && typeof d.retry_after === "number" ? d.retry_after : 60;
  return Math.max(1, Math.ceil(s / 60));
}

export class ApiError extends Error {
  status: number;
  /** Kod błędu z backendu, gdy `detail` jest obiektem, np. {"code": "LAST_ADMIN"} */
  code: string | null;
  /** Surowe `detail` z odpowiedzi (string albo obiekt z dodatkowymi danymi) */
  detail: unknown;
  constructor(status: number, message: string, detail: unknown = null) {
    super(message);
    this.status = status;
    this.detail = detail;
    this.code =
      detail && typeof detail === "object" && "code" in detail
        ? String((detail as { code: unknown }).code)
        : null;
  }
}

/** Odpowiedź 202 z backendu: akcja trafiła do akceptacji admina zamiast wykonać się od razu. */
export function isPendingApproval(res: unknown): boolean {
  return (
    typeof res === "object" &&
    res !== null &&
    (res as { status?: unknown }).status === "pending_approval"
  );
}

export function getTokens() {
  if (typeof window === "undefined") return { access: null, refresh: null };
  return {
    access: localStorage.getItem("splitvex_access"),
    refresh: localStorage.getItem("splitvex_refresh"),
  };
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem("splitvex_access", access);
  localStorage.setItem("splitvex_refresh", refresh);
}

export function clearTokens() {
  localStorage.removeItem("splitvex_access");
  localStorage.removeItem("splitvex_refresh");
}

/** Zdarzenie przeglądarki: sesja wygasła i nie da się jej odświeżyć */
export const SESSION_EXPIRED_EVENT = "splitvex:session-expired";

/** E-mail świeżo zarejestrowanego konta, czekającego na kod (sessionStorage, nie URL) */
export const PENDING_VERIFY_EMAIL_KEY = "splitvex:pending-verify-email";

/** E-mail przekazywany z logowania do formularza wymuszonej zmiany hasła (sessionStorage, nie URL) */
export const FORCED_CHANGE_EMAIL_KEY = "splitvex_forced_change_email";

async function tryRefreshToken(): Promise<string | null> {
  const { refresh } = getTokens();
  if (!refresh) return null;

  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refresh }),
  });

  if (!res.ok) {
    clearTokens();
    // Sesja unieważniona (blokada konta, wymuszona zmiana hasła) — AuthProvider wyloguje
    if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    return null;
  }

  const data = await res.json();
  setTokens(data.access_token, data.refresh_token);
  return data.access_token;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retry = true
): Promise<T> {
  const { access } = getTokens();
  const headers = new Headers(options.headers);

  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (access) {
    headers.set("Authorization", `Bearer ${access}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && retry) {
    const newAccess = await tryRefreshToken();
    if (newAccess) {
      return apiFetch<T>(path, options, false);
    }
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ detail: "Request failed" }));
    const detail = body.detail ?? "Request failed";
    const message =
      typeof detail === "string"
        ? detail
        : (detail as { code?: string }).code ?? "Request failed";
    throw new ApiError(res.status, message, detail);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}