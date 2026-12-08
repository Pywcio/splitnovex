"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AuthShell } from "@/components/auth-shell";
import { OtpInput } from "@/components/otp-input";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "@/i18n/navigation";
import { ApiError } from "@/lib/api";

const RESEND_COOLDOWN = 60;

export default function VerifyEmailPage() {
  const t = useTranslations("auth");
  const { user, loading, verifyEmail, resendVerification, logout } = useAuth();
  const router = useRouter();

  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Kod został wysłany przy rejestracji, więc zaczynamy z aktywnym odliczaniem
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN);

  // Niezalogowany -> login, już zweryfikowany -> aplikacja
  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    else if (user.is_email_verified) router.replace("/");
  }, [loading, user, router]);

  // Odliczanie: co sekundę zmniejszamy licznik, aż dojdzie do zera
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function submit(value: string) {
    if (!/^\d{6}$/.test(value) || submitting) return;
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      await verifyEmail(value);
      router.replace("/");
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
    setInfo(null);
    try {
      await resendVerification();
      setInfo(t("codeResent"));
      setCode("");
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 429)) {
        setError(t("genericError"));
      }
    } finally {
      setCooldown(RESEND_COOLDOWN);
    }
  }

  if (loading || !user || user.is_email_verified) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--text-primary)]" />
      </div>
    );
  }

  return (
    <AuthShell>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            {t("verifyTitle")}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t("verifySubtitle", { email: user.email })}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(code);
          }}
          className="space-y-4"
        >
          {error && (
            <div className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2.5 text-xs text-[var(--negative-text)]">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
              {info}
            </div>
          )}

          <OtpInput
            value={code}
            onChange={setCode}
            onComplete={submit}
            disabled={submitting}
            ariaLabel={t("codeLabel")}
          />

          <button
            type="submit"
            disabled={submitting || !/^\d{6}$/.test(code)}
            className="h-10 w-full cursor-pointer rounded-md bg-[var(--accent-primary)] text-sm font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? t("loading") : t("verifyButton")}
          </button>
        </form>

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
              logout();
              router.replace("/login");
            }}
            className="cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {t("useOtherAccount")}
          </button>
        </div>
      </div>
    </AuthShell>
  );
}
