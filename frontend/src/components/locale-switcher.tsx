"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useAuth } from "@/context/auth-context";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

type Locale = (typeof routing.locales)[number];

/**
 * Przełącznik PL/EN. Zmiana języka = przejście na ten sam adres z innym
 * prefiksem (/groups/1 -> /en/groups/1). next-intl zapisuje wybór w cookie
 * NEXT_LOCALE, więc przy następnej wizycie middleware od razu wybierze język.
 * Zalogowanym zapisujemy język także w profilu, żeby maile szły w tym języku.
 */
export function LocaleSwitcher() {
  const t = useTranslations("nav");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const { user, updateLocale } = useAuth();
  const [pending, startTransition] = useTransition();

  function change(next: Locale) {
    if (next === locale || pending) return;
    if (user) updateLocale(next).catch(() => {});
    // usePathname z next-intl nie zawiera query (?tab=requests), dokładamy je ręcznie
    const href = pathname + window.location.search;
    startTransition(() => router.replace(href, { locale: next }));
  }

  return (
    <div
      role="group"
      aria-label={t("language")}
      className="inline-flex h-8 items-center rounded-md border border-[var(--border-default)] p-0.5"
    >
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => change(l)}
          aria-pressed={l === locale}
          disabled={pending}
          className={`h-full cursor-pointer rounded px-2 text-[11px] font-semibold uppercase transition-colors ${
            l === locale
              ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
