"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AuthShell } from "@/components/auth-shell";
import { GoogleSignIn } from "@/components/google-sign-in";
import { LegalConsent } from "@/components/legal/legal-links";
import { useAuth } from "@/context/auth-context";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError } from "@/lib/api";

export default function RegisterPage() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const { register } = useAuth();
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await register(name, email, password, locale);
      router.replace("/verify-email");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(t("emailTaken"));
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
            {t("registerTitle")}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t("registerSubtitle")}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2.5 text-xs text-[var(--negative-text)]">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="name"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              {t("name")}
            </label>
            <input
              id="name"
              type="text"
              required
              minLength={2}
              placeholder={t("namePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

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
            <label
              htmlFor="password"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              {t("password")}
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder={t("passwordHint")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-10 w-full cursor-pointer rounded-md bg-[var(--accent-primary)] text-sm font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? t("loading") : t("registerButton")}
          </button>
        </form>

        <GoogleSignIn mode="signup" />

        <LegalConsent />

        <p className="text-center text-xs text-[var(--text-secondary)]">
          {t("hasAccount")}{" "}
          <Link
            href="/login"
            className="font-medium text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80"
          >
            {t("signIn")}
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}