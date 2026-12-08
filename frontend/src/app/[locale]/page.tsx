"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Plus, Users, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { Link, useRouter } from "@/i18n/navigation";
import { apiFetch } from "@/lib/api";
import { Toggle } from "@/components/toggle";
import { FriendsOverview, FriendUser, GroupDetail, GroupListItem } from "@/lib/types";

export default function GroupsPage() {
  const t = useTranslations("groups");
  const tSettings = useTranslations("groupSettings");
  const router = useRouter();

  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  // Formularz nowej grupy
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState<"PLN" | "EUR" | "USD" | "GBP">("PLN");
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [emailInput, setEmailInput] = useState("");
  const [inviteEmails, setInviteEmails] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [onlyAdminInvite, setOnlyAdminInvite] = useState(false);
  const [onlyAdminEdit, setOnlyAdminEdit] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [gData, fData] = await Promise.all([
        apiFetch<GroupListItem[]>("/groups"),
        apiFetch<FriendsOverview>("/friends"),
      ]);
      setGroups(gData);
      setFriends(fData.friends);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function toggleFriend(id: string) {
    setSelectedFriends((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function addInviteEmail() {
    const clean = emailInput.trim().toLowerCase();
    if (!clean || !clean.includes("@")) return;
    if (!inviteEmails.includes(clean)) {
      setInviteEmails((prev) => [...prev, clean]);
    }
    setEmailInput("");
  }

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await apiFetch<GroupDetail>("/groups", {
        method: "POST",
        body: JSON.stringify({
          name,
          description: description || null,
          currency,
          friend_ids: selectedFriends,
          invite_emails: inviteEmails,
          only_admin_can_invite: onlyAdminInvite,
          only_admin_can_edit_expenses: onlyAdminEdit,
        }),
      });
      router.push(`/groups/${created.id}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            {t("title")}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            {t("subtitle")}
          </p>
        </div>

        <button
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
        >
          {showCreate ? (
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          ) : (
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          )}
          <span>{showCreate ? t("cancel") : t("newGroup")}</span>
        </button>
      </div>

      {/* Panel tworzenia nowej grupy */}
      {showCreate && (
        <form
          onSubmit={handleCreateGroup}
          className="mb-8 space-y-5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5"
        >
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {t("createTitle")}
          </h2>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("nameLabel")}
              </label>
              <input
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
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("currencyLabel")}
              </label>
              <select
                value={currency}
                onChange={(e) =>
                  setCurrency(e.target.value as "PLN" | "EUR" | "USD" | "GBP")
                }
                className="font-mono-num h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="PLN">PLN</option>
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {t("descLabel")}
            </label>
            <input
              type="text"
              placeholder={t("descPlaceholder")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          {/* Wybór z listy znajomych */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {t("selectFriendsLabel")}
            </label>
            {friends.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                {t("noFriendsHint")}
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {friends.map((f) => {
                  const checked = selectedFriends.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => toggleFriend(f.id)}
                      className={`flex cursor-pointer items-center justify-between rounded-md border px-3 py-2 text-left transition-colors ${
                        checked
                          ? "border-[var(--accent-primary)] bg-[var(--bg-subtle)]"
                          : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {f.name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {f.email}
                        </p>
                      </div>
                      <div
                        className={`h-4 w-4 shrink-0 rounded border ${
                          checked
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
                            : "border-[var(--border-strong)]"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Zaproszenia po adresie e-mail */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {t("inviteEmailsLabel")}
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                placeholder={t("inviteEmailPlaceholder")}
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addInviteEmail();
                  }
                }}
                className="h-9 flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <button
                type="button"
                onClick={addInviteEmail}
                className="h-9 cursor-pointer rounded-md border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                {t("addEmail")}
              </button>
            </div>
            {inviteEmails.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {inviteEmails.map((em) => (
                  <span
                    key={em}
                    className="inline-flex items-center gap-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-secondary)]"
                  >
                    {em}
                    <button
                      type="button"
                      onClick={() =>
                        setInviteEmails((prev) => prev.filter((x) => x !== em))
                      }
                      className="cursor-pointer hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 border-t border-[var(--border-default)] pt-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {tSettings("permissionsSection")}
            </p>
            {(
              [
                [onlyAdminInvite, setOnlyAdminInvite, tSettings("onlyAdminInvite"), tSettings("onlyAdminInviteDesc")],
                [onlyAdminEdit, setOnlyAdminEdit, tSettings("onlyAdminEdit"), tSettings("onlyAdminEditDesc")],
              ] as const
            ).map(([checked, setChecked, label, desc]) => (
              <div key={label} className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{label}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{desc}</p>
                </div>
                <Toggle checked={checked} onChange={setChecked} label={label} />
              </div>
            ))}
            <p className="text-[11px] text-[var(--text-muted)]">{t("permissionsLaterHint")}</p>
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border-default)] pt-4">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-9 cursor-pointer rounded-md border border-[var(--border-default)] px-4 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {t("cancel")}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 cursor-pointer rounded-md bg-[var(--accent-primary)] px-4 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50"
            >
              {t("createSubmit")}
            </button>
          </div>
        </form>
      )}

      {/* Lista grup */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {t("emptyTitle")}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {t("emptyDesc")}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {groups.map((g) => (
            <Link
              key={g.id}
              href={`/groups/${g.id}`}
              className="group flex flex-col justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {g.name}
                  </h3>
                  {g.description && (
                    <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {g.description}
                    </p>
                  )}
                </div>
                <span className="font-mono-num shrink-0 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                  {g.currency}
                </span>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[var(--border-default)] pt-3 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="font-mono-num">
                    {t("membersCount", { count: g.member_count })}
                  </span>
                </span>
                {g.pending_requests_count > 0 && (
                  <span className="font-mono-num rounded bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary-fg)]">
                    {t("pendingRequestsBadge", { count: g.pending_requests_count })}
                  </span>
                )}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}