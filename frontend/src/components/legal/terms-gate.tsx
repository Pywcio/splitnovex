"use client";

import { useState } from "react";
import { FileCheck2, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { BrandMark } from "@/components/auth-shell";
import { LegalLinks, TermsCheckbox } from "@/components/legal/legal-links";
import { useAuth } from "@/context/auth-context";
import { Link } from "@/i18n/navigation";
import { apiFetch, User } from "@/lib/api";

/**
 * Ekran akceptacji Regulaminu — zamiast aplikacji, dopóki użytkownik nie zaakceptuje
 * aktualnej wersji. Dotyczy: kont założonych przez Google z ekranu logowania, kont
 * sprzed wprowadzenia Regulaminu i wszystkich po zmianie jego wersji (TERMS_VERSION).
 */
export function TermsGate({ updated }: { updated: boolean }) {
  const t = useTranslations("legal");
  const { replaceUser, logout } = useAuth();
  const [checked, setChecked] = useState(false);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function accept() {
    if (!checked) {
      setMissing(true);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      replaceUser(await apiFetch<User>("/account/terms/accept", { method: "POST" }));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <BrandMark />
        <div className="space-y-5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-6">
          <div className="flex items-start gap-3">
            <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
            <div className="space-y-1.5">
              <h1 className="text-base font-semibold text-[var(--text-primary)]">
                {updated ? t("gateTitleUpdated") : t("gateTitle")}
              </h1>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {updated ? t("gateDescUpdated") : t("gateDesc")}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <TermsCheckbox
              checked={checked}
              invalid={missing && !checked}
              onChange={(v) => {
                setChecked(v);
                if (v) setMissing(false);
              }}
            />
            {missing && !checked && (
              <p role="alert" className="pl-6.5 text-[11px] text-[var(--negative)]">
                {t("acceptRequired")}
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2 text-xs text-[var(--negative-text)]">
              {t("gateError")}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={logout}
              className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[var(--border-default)] px-4 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t("gateLogout")}
            </button>
            <button
              type="button"
              onClick={accept}
              disabled={busy}
              className="h-9 cursor-pointer rounded-md bg-[var(--accent-primary)] px-4 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50"
            >
              {t("gateAccept")}
            </button>
          </div>

          <p className="border-t border-[var(--border-default)] pt-4 text-[11px] leading-relaxed text-[var(--text-muted)]">
            {t.rich("gateDecline", {
              settings: (chunks) => (
                <Link href="/settings" className="text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>
        <LegalLinks />
      </div>
    </div>
  );
}
