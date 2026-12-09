"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AuthShell } from "@/components/auth-shell";
import { GoogleSignIn } from "@/components/google-sign-in";
import { useAuth } from "@/context/auth-context";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, retryMinutes, FORCED_CHANGE_EMAIL_KEY } from "@/lib/api";

export default function LoginPage() {
  const t = useTranslations("auth");
  const { login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [accountDeleted, setAccountDeleted] = useState(false);

  // Po usunięciu konta Ustawienia kierują tu z ?deleted=1 — pokazujemy potwierdzenie
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deleted") === "1") setAccountDeleted(true);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login(email, password);
      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError(t("rateLimited", { minutes: retryMinutes(err) }));
      } else if (err instanceof ApiError && err.status === 401) {
        setError(t("invalidCredentials"));
      } else if (err instanceof ApiError && err.code === "ACCOUNT_BLOCKED") {
        setError(t("accountBlocked"));
      } else if (err instanceof ApiError && err.code === "PASSWORD_CHANGE_REQUIRED") {
        // Backend wysłał już kod na e-mail — przechodzimy prosto do formularza kodu
        sessionStorage.setItem(FORCED_CHANGE_EMAIL_KEY, email.trim().toLowerCase());
        router.replace("/forgot-password");
      } else {
        setError(t("genericError"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            {t("loginTitle")}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t("loginSubtitle")}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {accountDeleted && !error && (
            <div role="status" className="rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
              {t("accountDeleted")}
            </div>
          )}
          {error && (
            <div className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2.5 text-xs text-[var(--negative-text)]">
              {error}
            </div>
          )}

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
              className="h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                {t("password")}
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
              >
                {t("forgotPasswordLink")}
              </Link>
            </div>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-10 w-full cursor-pointer rounded-md bg-[var(--accent-primary)] text-sm font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? t("loading") : t("loginButton")}
          </button>
        </form>

        <GoogleSignIn mode="signin" />

        <p className="text-center text-xs text-[var(--text-secondary)]">
          {t("noAccount")}{" "}
          <Link
            href="/register"
            className="font-medium text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80"
          >
            {t("createAccount")}
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}