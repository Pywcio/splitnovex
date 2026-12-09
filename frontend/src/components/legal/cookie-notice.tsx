"use client";

import { useEffect, useState } from "react";
import { Cookie } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export const COOKIE_NOTICE_KEY = "splitvex_cookie_notice";

/**
 * Informacja o plikach cookie. Serwis używa WYŁĄCZNIE niezbędnej pamięci przeglądarki
 * (logowanie, język, motyw) — prawo (art. 399 Prawa komunikacji elektronicznej / ePrivacy)
 * nie wymaga na nią zgody, tylko informacji. Dlatego jest tu "OK", a nie "Akceptuj/Odrzuć":
 * nie ma czego odrzucić. Gdyby kiedyś doszła analityka lub reklamy, potrzebny będzie
 * prawdziwy baner zgody, który blokuje te skrypty do czasu kliknięcia "Akceptuj".
 */
export function CookieNotice() {
  const t = useTranslations("legal");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      setVisible(localStorage.getItem(COOKIE_NOTICE_KEY) !== "1");
    } catch {
      // Tryb prywatny bez localStorage — po prostu nie pokazujemy
    }
  }, []);

  if (!visible) return null;

  function dismiss() {
    try {
      localStorage.setItem(COOKIE_NOTICE_KEY, "1");
    } catch {}
    setVisible(false);
  }

  return (
    <div
      role="region"
      aria-label={t("cookiesLink")}
      // Na telefonie nad dolnym menu aplikacji, na desktopie w lewym dolnym rogu
      className="fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-50 sm:inset-x-auto sm:bottom-5 sm:left-5 sm:max-w-sm"
    >
      <div className="flex items-start gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-lg shadow-black/20">
        <Cookie className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
        <div className="min-w-0 flex-1 space-y-3">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {t("cookieNotice")}{" "}
            <Link
              href="/privacy#cookies"
              className="text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80"
            >
              {t("learnMore")}
            </Link>
          </p>
          <button
            onClick={dismiss}
            className="h-8 cursor-pointer rounded-md bg-[var(--accent-primary)] px-4 text-xs font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
          >
            {t("cookieOk")}
          </button>
        </div>
      </div>
    </div>
  );
}
