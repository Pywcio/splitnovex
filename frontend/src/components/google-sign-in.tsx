"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "@/i18n/navigation";
import { ApiError, apiFetch, retryMinutes, FORCED_CHANGE_EMAIL_KEY } from "@/lib/api";

// ---------------------------------------------------------------------------
// Minimalne typy Google Identity Services (https://accounts.google.com/gsi/client)
// ---------------------------------------------------------------------------
interface GsiCredentialResponse {
  credential: string;
}
interface GsiCodeResponse {
  code?: string;
  state?: string;
  scope?: string;
  error?: string;
}
interface GsiCodeClient {
  requestCode: () => void;
}
interface GsiApi {
  accounts: {
    id: {
      initialize: (cfg: {
        client_id: string;
        callback: (r: GsiCredentialResponse) => void;
        ux_mode?: "popup" | "redirect";
        auto_select?: boolean;
        itp_support?: boolean;
      }) => void;
      renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
    };
    oauth2: {
      initCodeClient: (cfg: {
        client_id: string;
        scope: string;
        ux_mode: "popup";
        state?: string;
        select_account?: boolean;
        callback: (r: GsiCodeResponse) => void;
        error_callback?: (e: { type: string }) => void;
      }) => GsiCodeClient;
    };
  };
}
declare global {
  interface Window {
    google?: GsiApi;
  }
}

const GSI_SRC = "https://accounts.google.com/gsi/client";

function loadGsiScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
  return new Promise((resolve, reject) => {
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => reject(new Error("GSI load failed")));
    if (!existing) {
      script.src = GSI_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

/** E-mail z ID tokenu — tylko do UI (formularz zmiany hasła); weryfikuje go backend. */
function emailFromCredential(credential: string): string | null {
  try {
    const b64 = credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const json = JSON.parse(new TextDecoder().decode(bytes));
    return typeof json.email === "string" ? json.email.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Losowy `state` — wiąże odpowiedź z okienka Google z tym konkretnym kliknięciem. */
function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Oficjalne, kolorowe logo „G” — wytyczne Google zabraniają zmieniania jego kolorów. */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="h-[18px] w-[18px] shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

interface GoogleConfig {
  client_id: string | null;
  code_flow?: boolean;
}

/**
 * Logowanie / rejestracja przez Google.
 *
 * Gdy backend ma Client Secret (code_flow), pokazujemy WŁASNY przycisk w stylu aplikacji:
 * okienko Google zwraca jednorazowy kod, a backend wymienia go w Google na tokeny
 * (z sekretem, którego przeglądarka nigdy nie widzi) i dopiero wtedy loguje.
 * Bez sekretu — zapasowo gotowy przycisk Google (ID token). Bez Client ID — nic.
 */
export function GoogleSignIn({
  mode,
  acceptTerms = false,
  beforeStart,
}: {
  mode: "signin" | "signup";
  /** Checkbox Regulaminu z rejestracji — przekazywany do backendu jako dowód akceptacji */
  acceptTerms?: boolean;
  /** Wywoływane przed otwarciem okna Google; false = nie otwieraj (np. brak akceptacji) */
  beforeStart?: () => boolean;
}) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const { loginWithGoogle } = useAuth();
  const [config, setConfig] = useState<GoogleConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<GoogleConfig>("/auth/google/config", {}, false)
      .then(setConfig)
      .catch(() => setConfig(null));
  }, []);

  /** Wspólna obsługa: zaloguj i przejdź dalej albo pokaż właściwy komunikat. */
  const finishLogin = useCallback(
    async (proof: { credential: string } | { code: string }) => {
      setError(null);
      try {
        await loginWithGoogle(proof, locale, acceptTerms);
        router.replace("/");
      } catch (err) {
        if (err instanceof ApiError && err.status === 429) {
          setError(t("rateLimited", { minutes: retryMinutes(err) }));
        } else if (err instanceof ApiError && err.code === "ACCOUNT_BLOCKED") {
          setError(t("accountBlocked"));
        } else if (err instanceof ApiError && err.code === "PASSWORD_CHANGE_REQUIRED") {
          const detail = err.detail as { email?: unknown } | null;
          const email =
            typeof detail?.email === "string"
              ? detail.email
              : "credential" in proof
                ? emailFromCredential(proof.credential)
                : null;
          if (email) sessionStorage.setItem(FORCED_CHANGE_EMAIL_KEY, email);
          router.replace("/forgot-password");
        } else if (err instanceof ApiError && err.code === "GOOGLE_UNAVAILABLE") {
          setError(t("googleUnavailable"));
        } else {
          setError(t("googleError"));
        }
      }
    },
    [loginWithGoogle, locale, router, t, acceptTerms]
  );

  if (!config?.client_id) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
        <span className="h-px flex-1 bg-[var(--border-default)]" />
        {t("orDivider")}
        <span className="h-px flex-1 bg-[var(--border-default)]" />
      </div>
      {config.code_flow ? (
        <GoogleCustomButton clientId={config.client_id} onCode={finishLogin} onError={setError} beforeStart={beforeStart} />
      ) : (
        <GoogleRenderedButton clientId={config.client_id} mode={mode} onCredential={finishLogin} onError={setError} />
      )}
      {error && (
        <p
          role="alert"
          className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2 text-xs text-[var(--negative-text)]"
        >
          {error}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Własny przycisk (OAuth 2.0 authorization code, okienko popup)
// ---------------------------------------------------------------------------
function GoogleCustomButton({
  clientId,
  onCode,
  onError,
  beforeStart,
}: {
  clientId: string;
  onCode: (proof: { code: string }) => Promise<void>;
  onError: (msg: string | null) => void;
  beforeStart?: () => boolean;
}) {
  const t = useTranslations("auth");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  // Skrypt Google ładujemy od razu, żeby kliknięcie mogło SYNCHRONICZNIE otworzyć okienko
  // (inaczej przeglądarka uzna je za niechciany pop-up i zablokuje).
  useEffect(() => {
    mounted.current = true;
    loadGsiScript()
      .then(() => mounted.current && setReady(true))
      .catch(() => mounted.current && onError(t("googleError")));
    return () => {
      mounted.current = false;
    };
  }, [onError, t]);

  function handleClick() {
    if (!window.google?.accounts?.oauth2 || busy) return;
    onError(null);
    if (beforeStart && !beforeStart()) return;
    const state = randomState();
    const client = window.google.accounts.oauth2.initCodeClient({
      client_id: clientId,
      scope: "openid email profile",
      ux_mode: "popup",
      state,
      select_account: true,
      callback: async (response) => {
        if (response.error) {
          // access_denied = użytkownik anulował zgodę — to nie błąd
          if (response.error !== "access_denied") onError(t("googleError"));
          return;
        }
        if (!response.code || response.state !== state) {
          onError(t("googleError"));
          return;
        }
        setBusy(true);
        try {
          await onCode({ code: response.code });
        } finally {
          if (mounted.current) setBusy(false);
        }
      },
      error_callback: (e) => {
        if (e.type === "popup_failed_to_open") onError(t("googlePopupBlocked"));
        // popup_closed — użytkownik zamknął okienko, nic nie pokazujemy
      },
    });
    client.requestCode();
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={!ready || busy}
      aria-busy={busy}
      className="flex h-10 w-full cursor-pointer items-center justify-center gap-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] focus-visible:border-[var(--border-strong)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? (
        <Loader2 className="h-[18px] w-[18px] animate-spin text-[var(--text-secondary)]" aria-hidden="true" />
      ) : (
        <GoogleLogo />
      )}
      {busy ? t("googleConnecting") : t("googleContinue")}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Zapasowo: gotowy przycisk Google (ID token) — gdy backend nie ma Client Secret
// ---------------------------------------------------------------------------
function GoogleRenderedButton({
  clientId,
  mode,
  onCredential,
  onError,
}: {
  clientId: string;
  mode: "signin" | "signup";
  onCredential: (proof: { credential: string }) => Promise<void>;
  onError: (msg: string | null) => void;
}) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const buttonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    // Rysuje przycisk Google dopasowany do motywu i szerokości formularza
    function render() {
      const el = buttonRef.current;
      if (cancelled || !el || !window.google) return;
      const dark = !document.documentElement.classList.contains("light");
      el.innerHTML = "";
      window.google.accounts.id.renderButton(el, {
        type: "standard",
        theme: dark ? "filled_black" : "outline",
        size: "large", // 40 px — tyle samo co nasze przyciski (h-10)
        shape: "rectangular",
        text: mode === "signup" ? "signup_with" : "continue_with",
        logo_alignment: "center",
        locale,
        width: Math.max(200, Math.min(400, Math.floor(el.getBoundingClientRect().width))),
      });
    }

    // Przełączenie motywu (klasa na <html>) = przerysowanie przycisku w nowych kolorach
    const observer = new MutationObserver(render);

    loadGsiScript()
      .then(() => {
        if (cancelled || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) => void onCredential({ credential }),
          ux_mode: "popup",
          auto_select: false,
          itp_support: true,
        });
        render();
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      })
      .catch(() => onError(t("googleError")));

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [clientId, locale, mode, onCredential, onError, t]);

  // Google renderuje tu własny przycisk (iframe) — wymagany przez ich zasady brandingu
  return <div ref={buttonRef} className="gsi-button flex h-10 w-full justify-center overflow-hidden rounded-md" />;
}
