"use client";

import { useTranslations } from "next-intl";
import { LegalLinks } from "@/components/legal/legal-links";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";

export function BrandMark() {
  return (
    <div className="inline-flex items-center gap-2.5">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        className="text-[var(--text-primary)]"
        aria-hidden="true"
      >
        <rect
          x="2"
          y="2"
          width="20"
          height="20"
          rx="4"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <line
          x1="12"
          y1="2"
          x2="12"
          y2="22"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <line
          x1="12"
          y1="13"
          x2="22"
          y2="13"
          stroke="currentColor"
          strokeWidth="1.75"
        />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
        SplitNoVEX
      </span>
    </div>
  );
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("brand");

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Lewy panel: surowy podgląd księgi rozliczeń (widoczny od desktopu) */}
      <div className="hidden flex-col justify-between border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-12 lg:flex">
        <BrandMark />

        <div className="max-w-md space-y-8">
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              {t("tagline")}
            </h1>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {t("description")}
            </p>
          </div>

          {/* Przykładowy wpis z wagami – realny fintech UI zamiast pustych haseł */}
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] px-4 py-3">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  {t("demoTitle")}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {t("demoMeta")}
                </p>
              </div>
              <span className="font-mono-num text-sm font-medium text-[var(--text-primary)]">
                360,00 PLN
              </span>
            </div>
            <div className="divide-y divide-[var(--border-default)] text-xs">
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[var(--text-secondary)]">Michał</span>
                <div className="flex items-center gap-4">
                  <span className="font-mono-num text-[var(--text-muted)]">
                    {t("demoWeight", { value: "1.5" })}
                  </span>
                  <span className="font-mono-num w-24 text-right text-[var(--positive)]">
                    +180,00 PLN
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[var(--text-secondary)]">Karolina</span>
                <div className="flex items-center gap-4">
                  <span className="font-mono-num text-[var(--text-muted)]">
                    {t("demoWeight", { value: "1.0" })}
                  </span>
                  <span className="font-mono-num w-24 text-right text-[var(--negative)]">
                    -120,00 PLN
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[var(--text-secondary)]">Tomek</span>
                <div className="flex items-center gap-4">
                  <span className="font-mono-num text-[var(--text-muted)]">
                    {t("demoWeight", { value: "0.5" })}
                  </span>
                  <span className="font-mono-num w-24 text-right text-[var(--negative)]">
                    -60,00 PLN
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="font-mono-num text-xs text-[var(--text-muted)]">
          SPLITNOVEX // LEDGER v0.1
        </p>
      </div>

      {/* Prawy panel: formularz */}
      <div className="relative flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="absolute top-4 right-4 flex items-center gap-2 sm:top-6 sm:right-6">
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <BrandMark />
          </div>
          {children}
        </div>
        <LegalLinks className="mt-10" />
      </div>
    </div>
  );
}