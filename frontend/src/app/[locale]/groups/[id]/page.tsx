"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Check, Copy, Mail, Trash2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/context/auth-context";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { FriendsOverview, FriendUser, GroupDetail } from "@/lib/types";

export default function GroupDetailPage() {
  const params = useParams<{ id: string }>();
  const groupId = params.id;
  const t = useTranslations("groups");
  const { user } = useAuth();
  const router = useRouter();

  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMsg, setInviteMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [gData, fData] = await Promise.all([
      apiFetch<GroupDetail>(`/groups/${groupId}`),
      apiFetch<FriendsOverview>("/friends"),
    ]);
    setGroup(gData);
    setFriends(fData.friends);
  }, [groupId]);

  useEffect(() => {
    loadData().catch(() => router.replace("/"));
  }, [loadData, router]);

  async function handleAddFriend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFriendId) return;
    await apiFetch(`/groups/${groupId}/members`, {
      method: "POST",
      body: JSON.stringify({ user_id: selectedFriendId }),
    });
    setSelectedFriendId("");
    await loadData();
  }

  async function handleInviteEmail(e: React.FormEvent) {
    e.preventDefault();
    setInviteMsg(null);
    try {
      await apiFetch(`/groups/${groupId}/invite`, {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail }),
      });
      setInviteEmail("");
      setInviteMsg({ type: "ok", text: t("inviteCreated") });
      await loadData();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const isMember = err.message.toLowerCase().includes("member");
        setInviteMsg({
          type: "err",
          text: isMember ? t("alreadyMember") : t("inviteAlreadySent"),
        });
      }
    }
  }

  async function handleDeleteGroup() {
    if (!window.confirm(t("deleteConfirm"))) return;
    await apiFetch(`/groups/${groupId}`, { method: "DELETE" });
    router.replace("/");
  }

  function copyLink(id: string, url: string) {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  if (!group) {
    return (
      <AppShell>
        <div className="h-32 animate-pulse rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
      </AppShell>
    );
  }

  const memberIds = new Set(group.members.map((m) => m.user.id));
  const availableFriends = friends.filter((f) => !memberIds.has(f.id));
  const isAdmin = group.members.some(
    (m) => m.user.id === user?.id && m.role === "ADMIN"
  );

  return (
    <AppShell>
      <div className="mb-6">
        <Link
          href="/"
          className="mb-4 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("backToGroups")}
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                {group.name}
              </h1>
              <span className="font-mono-num rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
                {group.currency}
              </span>
            </div>
            {group.description && (
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {group.description}
              </p>
            )}
          </div>

          {isAdmin && (
            <button
              onClick={handleDeleteGroup}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-xs text-[var(--text-muted)] transition-colors hover:border-red-900/60 hover:text-[var(--negative)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("deleteGroup")}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Lewa / Główna kolumna: Wydatki (wjedzie w Etapie 5) */}
        <div className="lg:col-span-2">
          <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {t("expensesPlaceholderTitle")}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {t("expensesPlaceholderDesc")}
            </p>
          </div>
        </div>

        {/* Prawa kolumna: Uczestnicy i Zaproszenia */}
        <div className="space-y-6">
          <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("membersSection")} ({group.members.length})
            </h2>

            <div className="divide-y divide-[var(--border-default)]">
              {group.members.map((m) => (
                <div
                  key={m.user.id}
                  className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {m.user.name}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {m.user.email}
                    </p>
                  </div>
                  {m.role === "ADMIN" && (
                    <span className="font-mono-num rounded border border-[var(--border-default)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                      ADMIN
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Dodaj ze znajomych */}
            {availableFriends.length > 0 && (
              <form
                onSubmit={handleAddFriend}
                className="mt-4 space-y-2 border-t border-[var(--border-default)] pt-4"
              >
                <select
                  value={selectedFriendId}
                  onChange={(e) => setSelectedFriendId(e.target.value)}
                  className="h-9 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                >
                  <option value="">{t("addFriendPlaceholder")}</option>
                  {availableFriends.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.email})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!selectedFriendId}
                  className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {t("addFriendBtn")}
                </button>
              </form>
            )}

            {/* Zaproś po adresie e-mail */}
            <form
              onSubmit={handleInviteEmail}
              className="mt-4 space-y-2 border-t border-[var(--border-default)] pt-4"
            >
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("inviteByEmailTitle")}
              </label>
              <input
                type="email"
                required
                placeholder={t("inviteEmailPlaceholder")}
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="h-9 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--accent-primary)] text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90"
              >
                <Mail className="h-3.5 w-3.5" />
                {t("inviteSendBtn")}
              </button>
              {inviteMsg && (
                <p
                  className={`text-[11px] ${
                    inviteMsg.type === "ok"
                      ? "text-[var(--positive)]"
                      : "text-[var(--negative)]"
                  }`}
                >
                  {inviteMsg.text}
                </p>
              )}
            </form>
          </section>

          {/* Oczekujące zaproszenia z przyciskiem Kopiuj Link */}
          {group.pending_invitations.length > 0 && (
            <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {t("pendingInvites")} ({group.pending_invitations.length})
              </h2>
              <div className="space-y-2.5">
                {group.pending_invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
                  >
                    <span className="truncate text-xs text-[var(--text-secondary)]">
                      {inv.email}
                    </span>
                    <button
                      onClick={() => copyLink(inv.id, inv.invite_url)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-80"
                    >
                      {copiedId === inv.id ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--positive)]" />
                          {t("copied")}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          {t("copyLink")}
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </AppShell>
  );
}