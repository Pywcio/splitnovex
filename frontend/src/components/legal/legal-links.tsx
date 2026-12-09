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

/**
 * Checkbox akceptacji Regulaminu (rejestracja i ekran akceptacji w aplikacji).
 * Nigdy nie jest zaznaczony z góry — zgoda musi być aktywnym działaniem użytkownika.
 * Polityki prywatności się nie „akceptuje” (to informacja, nie umowa) — tylko potwierdza zapoznanie.
 */
export function TermsCheckbox({
  checked,
  onChange,
  invalid = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  invalid?: boolean;
}) {
  const t = useTranslations("legal");
  const cls = "text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80";
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
      <input
        type="checkbox"
        aria-required="true"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-invalid={invalid}
        className={`mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-[var(--accent-primary)] ${
          invalid ? "outline outline-2 outline-offset-1 outline-[var(--negative)]" : ""
        }`}
      />
      <span>
        {t.rich("acceptLabel", {
          terms: (chunks) => (
            <Link href="/terms" target="_blank" className={cls}>
              {chunks}
            </Link>
          ),
          privacy: (chunks) => (
            <Link href="/privacy" target="_blank" className={cls}>
              {chunks}
            </Link>
          ),
        })}
      </span>
    </label>
  );
}
