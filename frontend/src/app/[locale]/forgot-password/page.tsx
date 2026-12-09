"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AuthShell } from "@/components/auth-shell";
import { OtpInput } from "@/components/otp-input";
import { Link } from "@/i18n/navigation";
import { apiFetch, ApiError, retryMinutes, FORCED_CHANGE_EMAIL_KEY } from "@/lib/api";

const RESEND_COOLDOWN = 60;

type Step = "email" | "reset" | "done";

const inputClass =
  "h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none";
const primaryButtonClass =
  "h-10 w-full cursor-pointer rounded-md bg-[var(--accent-primary)] text-sm font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

export default function ForgotPasswordPage() {
  const t = useTranslations("auth");

  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  // Wymuszona zmiana hasła przez admina: kod już wysłany przy próbie logowania
  const [forced, setForced] = useState(false);

  useEffect(() => {
    const forcedEmail = sessionStorage.getItem(FORCED_CHANGE_EMAIL_KEY);
    if (!forcedEmail) return;
    sessionStorage.removeItem(FORCED_CHANGE_EMAIL_KEY);
    setEmail(forcedEmail);
    setForced(true);
    setStep("reset");
    setCooldown(RESEND_COOLDOWN);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  // Krok 1: prosimy o kod. Backend zawsze odpowiada 200 (nie zdradza, czy konto istnieje).
  async function requestCode() {
    await apiFetch(
      "/auth/forgot-password",
      { method: "POST", body: JSON.stringify({ email }) },
      false
    );
    setCooldown(RESEND_COOLDOWN);
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await requestCode();
      setStep("reset");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? t("rateLimited", { minutes: retryMinutes(err) })
          : t("genericError")
      );
    } finally {
      setSubmitting(false);
    }
  }

  // Krok 2: kod + nowe hasło
  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(
        "/auth/reset-password",
        {
          method: "POST",
          body: JSON.stringify({ email, code, new_password: password }),
        },
        false
      );
      setStep("done");
    } catch (err) {
      setCode("");
      if (err instanceof ApiError && err.status === 429) {
        setError(t("codeTooManyAttempts"));
      } else if (err instanceof ApiError && err.status === 400) {
        setError(t("codeInvalid"));
      } else {
        setError(t("genericError"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setError(null);
    setCode("");
    try {
      await requestCode();
    } catch {
      setError(t("genericError"));
    }
  }

  return (
    <AuthShell>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            {step === "done" ? t("resetDoneTitle") : forced ? t("forcedTitle") : t("forgotTitle")}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {step === "email" && t("forgotSubtitle")}
            {step === "reset" && (forced ? t("forcedSubtitle", { email }) : t("resetSubtitle", { email }))}
            {step === "done" && t("resetDoneSubtitle")}
          </p>
        </div>

        {error && (
          <div className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2.5 text-xs text-[var(--negative-text)]">
            {error}
          </div>
        )}

        {step === "email" && (
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="email"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                {t("email")}
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder={t("emailPlaceholder")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>
            <button type="submit" disabled={submitting} className={primaryButtonClass}>
              {submitting ? t("loading") : t("sendResetCode")}
            </button>
          </form>
        )}

        {step === "reset" && (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("codeLabel")}
              </span>
              <OtpInput
                value={code}
                onChange={setCode}
                disabled={submitting}
                ariaLabel={t("codeLabel")}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-password"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                {t("newPassword")}
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
              <p className="text-[11px] text-[var(--text-muted)]">{t("passwordHint")}</p>
            </div>

            <button
              type="submit"
              disabled={submitting || !/^\d{6}$/.test(code)}
              className={primaryButtonClass}
            >
              {submitting ? t("loading") : t("resetButton")}
            </button>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={handleResend}
                disabled={cooldown > 0}
                className="cursor-pointer font-medium text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80 disabled:cursor-not-allowed disabled:text-[var(--text-muted)] disabled:no-underline"
              >
                {cooldown > 0
                  ? t("resendIn", { seconds: cooldown })
                  : t("resendCode")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                }}
                className="cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t("changeEmail")}
              </button>
            </div>
          </form>
        )}

        {step === "done" && (
          <Link
            href="/login"
            className="flex h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] text-sm font-medium text-[var(--accent-primary-fg)] hover:opacity-90"
          >
            {t("backToLogin")}
          </Link>
        )}

        {step !== "done" && (
          <p className="text-center text-xs text-[var(--text-secondary)]">
            <Link
              href="/login"
              className="font-medium text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80"
            >
              {t("backToLogin")}
            </Link>
          </p>
        )}
      </div>
    </AuthShell>
  );
}
