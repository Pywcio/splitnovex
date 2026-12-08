"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AuthShell } from "@/components/auth-shell";
import { useAuth } from "@/context/auth-context";
import { Link, useRouter } from "@/i18n/navigation";
import { apiFetch } from "@/lib/api";
import { InvitationItem } from "@/lib/types";

export default function InviteLandingPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const t = useTranslations("invites");
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [invite, setInvite] = useState<InvitationItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch<InvitationItem>(`/invitations/${token}`, {}, false)
      .then((res) => setInvite(res))
      .catch(() => setError(t("notFound")));
  }, [token, t]);

  async function handleAccept() {
    setSubmitting(true);
    try {
      const res = await apiFetch<{ group_id: string | null }>(
        `/invitations/${token}/accept`,
        { method: "POST" }
      );
      router.replace(res.group_id ? `/groups/${res.group_id}` : "/");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      {error ? (
        <div className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] p-4 text-sm text-[var(--negative-text)]">
          {error}
        </div>
      ) : !invite || authLoading ? (
        <div className="flex justify-center py-8">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--text-primary)]" />
        </div>
      ) : invite.status !== "PENDING" ? (
        <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 text-sm text-[var(--text-secondary)]">
          {t("inactive")}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <p className="font-mono-num text-xs uppercase tracking-wider text-[var(--text-muted)]">
              {t("landingTitle")}
            </p>
            <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {invite.group_name}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t("invitedBy", {
                name: invite.inviter_name,
                email: invite.inviter_email,
              })}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {t("landingForEmail", { email: invite.email })}
            </p>
          </div>

          {!user ? (
            <div className="space-y-2.5">
              <Link
                href="/login"
                className="flex h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] text-sm font-medium text-[var(--accent-primary-fg)] hover:opacity-90"
              >
                {t("loginToAccept")}
              </Link>
              <Link
                href="/register"
                className="flex h-10 w-full items-center justify-center rounded-md border border-[var(--border-default)] text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                {t("registerToAccept")}
              </Link>
            </div>
          ) : !user.is_email_verified ? (
            <Link
              href="/verify-email"
              className="flex h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] text-sm font-medium text-[var(--accent-primary-fg)] hover:opacity-90"
            >
              {t("verifyToAccept")}
            </Link>
          ) : user.email !== invite.email ? (
            <div className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] p-3.5 text-xs text-[var(--negative-text)]">
              {t("wrongEmail", { target: invite.email, current: user.email })}
            </div>
          ) : (
            <button
              onClick={handleAccept}
              disabled={submitting}
              className="h-10 w-full cursor-pointer rounded-md bg-[var(--accent-primary)] text-sm font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50"
            >
              {t("accept")}
            </button>
          )}
        </div>
      )}
    </AuthShell>
  );
}