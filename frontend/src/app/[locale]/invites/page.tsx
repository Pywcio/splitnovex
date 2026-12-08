"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { useRouter } from "@/i18n/navigation";
import { apiFetch } from "@/lib/api";
import { InvitationItem } from "@/lib/types";

export default function InvitesPage() {
  const t = useTranslations("invites");
  const router = useRouter();
  const [invites, setInvites] = useState<InvitationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadInvites = useCallback(async () => {
    try {
      const res = await apiFetch<InvitationItem[]>("/invitations/incoming");
      setInvites(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvites();
  }, [loadInvites]);

  async function handleAccept(token: string) {
    const res = await apiFetch<{ group_id: string | null }>(
      `/invitations/${token}/accept`,
      { method: "POST" }
    );
    if (res.group_id) {
      router.push(`/groups/${res.group_id}`);
    } else {
      await loadInvites();
    }
  }

  async function handleDecline(token: string) {
    await apiFetch(`/invitations/${token}/decline`, { method: "POST" });
    await loadInvites();
  }

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
          {t("title")}
        </h1>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          {t("subtitle")}
        </p>
      </div>

      {loading ? (
        <div className="h-24 animate-pulse rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
      ) : invites.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {t("emptyTitle")}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {t("emptyDesc")}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {invites.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-4 p-4"
            >
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {inv.group_name}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {t("invitedBy", {
                    name: inv.inviter_name,
                    email: inv.inviter_email,
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleAccept(inv.token)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t("accept")}
                </button>
                <button
                  onClick={() => handleDecline(inv.token)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-[var(--border-default)] px-2.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                  {t("decline")}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}