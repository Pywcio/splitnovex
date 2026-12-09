"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Stopka z linkami do dokumentów — na stronach logowania, w aplikacji i na stronach prawnych */
export function LegalLinks({ className = "" }: { className?: string }) {
  const t = useTranslations("legal");
  const link = "hover:text-[var(--text-primary)] transition-colors";
  return (
    <nav
      aria-label={t("footerLabel")}
      className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-muted)] ${className}`}
    >
      <span className="font-mono-num">© {new Date().getFullYear()} SplitNoVEX</span>
      <Link href="/privacy" className={link}>
        {t("privacyTitle")}
      </Link>
      <Link href="/terms" className={link}>
        {t("termsTitle")}
      </Link>
      <Link href="/privacy#cookies" className={link}>
        {t("cookiesLink")}
      </Link>
    </nav>
  );
}

/** Zdanie o akceptacji dokumentów — pod formularzem rejestracji/logowania (także przez Google) */
export function LegalConsent() {
  const t = useTranslations("legal");
  const cls = "text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]";
  return (
    <p className="text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
      {t.rich("consent", {
        terms: (chunks) => (
          <Link href="/terms" className={cls}>
            {chunks}
          </Link>
        ),
        privacy: (chunks) => (
          <Link href="/privacy" className={cls}>
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}
