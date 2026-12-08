"use client";

import { useState } from "react";
import { LogOut, Shield, ShieldOff, Trash2, UserMinus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { GroupBalances, GroupDetail } from "@/lib/types";
import { Toggle } from "@/components/toggle";

interface GroupSettingsPanelProps {
  group: GroupDetail;
  balances: GroupBalances;
  currentUserId: string;
  onUpdated: () => Promise<void>;
}

type Message = { type: "ok" | "err"; text: string } | null;

const sectionClass =
  "rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4";
const headingClass =
  "mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]";
const inputClass =
  "h-9 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none";

export function GroupSettingsPanel({
  group,
  balances,
  currentUserId,
  onUpdated,
}: GroupSettingsPanelProps) {
  const t = useTranslations("groupSettings");
  const router = useRouter();
  const isAdmin = group.my_role === "ADMIN";

  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description ?? "");
  const [busy, setBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState<Message>(null);
  const [membersMsg, setMembersMsg] = useState<Message>(null);
  const [dangerMsg, setDangerMsg] = useState<Message>(null);

  const balanceOf = (userId: string) =>
    balances.balances.find((b) => b.user.id === userId)?.net_balance ?? 0;

  /** Zamienia kod błędu z backendu na przetłumaczony komunikat. */
  function errorText(err: unknown): string {
    if (err instanceof ApiError) {
      if (err.code === "BALANCE_NOT_SETTLED") {
        const balance = (err.detail as { balance?: number }).balance ?? 0;
        return t("errBalanceNotSettled", {
          balance: formatMoney(balance, group.currency, true),
        });
      }
      if (err.code === "LAST_ADMIN") return t("errLastAdmin");
      if (err.code === "LAST_MEMBER") return t("errLastMember");
      if (err.status === 403) return t("errNoPermission");
    }
    return t("errGeneric");
  }

  async function patchSettings(body: Record<string, unknown>, okText?: string) {
    setBusy(true);
    setInfoMsg(null);
    try {
      await apiFetch(`/groups/${group.id}/settings`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      await onUpdated();
      if (okText) setInfoMsg({ type: "ok", text: okText });
    } catch (err) {
      setInfoMsg({ type: "err", text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function memberAction(action: () => Promise<unknown>) {
    setBusy(true);
    setMembersMsg(null);
    try {
      await action();
      await onUpdated();
    } catch (err) {
      setMembersMsg({ type: "err", text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave() {
    if (!window.confirm(t("leaveConfirm"))) return;
    setDangerMsg(null);
    try {
      await apiFetch(`/groups/${group.id}/leave`, { method: "POST" });
      router.replace("/");
    } catch (err) {
      setDangerMsg({ type: "err", text: errorText(err) });
    }
  }

  async function handleDeleteGroup() {
    if (!window.confirm(t("deleteConfirm"))) return;
    setDangerMsg(null);
    try {
      await apiFetch(`/groups/${group.id}`, { method: "DELETE" });
      router.replace("/");
    } catch (err) {
      setDangerMsg({ type: "err", text: errorText(err) });
    }
  }

  const msgClass = (m: NonNullable<Message>) =>
    `text-[11px] ${m.type === "ok" ? "text-[var(--positive)]" : "text-[var(--negative)]"}`;

  return (
    <div className="space-y-4">
      {/* Informacje o grupie */}
      {isAdmin && (
        <section className={sectionClass}>
          <h2 className={headingClass}>{t("infoSection")}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              patchSettings({ name, description }, t("saved"));
            }}
            className="space-y-3"
          >
            <div className="space-y-1.5">
              <label htmlFor="group-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("name")}
              </label>
              <input
                id="group-name"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="group-desc" className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("description")}
              </label>
              <input
                id="group-desc"
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              {infoMsg ? <p className={msgClass(infoMsg)}>{infoMsg.text}</p> : <span />}
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-8 cursor-pointer items-center rounded-md bg-[var(--accent-primary)] px-3 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50"
              >
                {t("save")}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Uprawnienia */}
      <section className={sectionClass}>
        <h2 className={headingClass}>{t("permissionsSection")}</h2>
        <div className="divide-y divide-[var(--border-default)]">
          {(
            [
              ["only_admin_can_invite", t("onlyAdminInvite"), t("onlyAdminInviteDesc")],
              ["only_admin_can_edit_expenses", t("onlyAdminEdit"), t("onlyAdminEditDesc")],
            ] as const
          ).map(([key, label, desc]) => (
            <div key={key} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">{label}</p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{desc}</p>
              </div>
              <Toggle
                checked={group[key]}
                disabled={!isAdmin || busy}
                label={label}
                onChange={(value) => patchSettings({ [key]: value })}
              />
            </div>
          ))}
        </div>
        {!isAdmin && (
          <p className="mt-3 text-[11px] text-[var(--text-muted)]">{t("onlyAdminsChange")}</p>
        )}
      </section>

      {/* Członkowie i role */}
      <section className={sectionClass}>
        <h2 className={headingClass}>
          {t("membersSection")} ({group.members.length})
        </h2>
        <div className="divide-y divide-[var(--border-default)]">
          {group.members.map((m) => {
            const isMe = m.user.id === currentUserId;
            const memberIsAdmin = m.role === "ADMIN";
            const balance = balanceOf(m.user.id);
            return (
              <div key={m.user.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {m.user.name}
                      {isMe && <span className="text-[var(--text-muted)]"> ({t("you")})</span>}
                    </p>
                    {memberIsAdmin && (
                      <span className="font-mono-num rounded border border-[var(--border-default)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                        {t("roleAdmin")}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    {m.user.email} ·{" "}
                    <span
                      className={`font-mono-num ${
                        balance > 0
                          ? "text-[var(--positive)]"
                          : balance < 0
                          ? "text-[var(--negative)]"
                          : ""
                      }`}
                    >
                      {formatMoney(balance, group.currency, true)}
                    </span>
                  </p>
                </div>

                {isAdmin && !isMe && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      title={memberIsAdmin ? t("revokeAdmin") : t("makeAdmin")}
                      aria-label={memberIsAdmin ? t("revokeAdmin") : t("makeAdmin")}
                      onClick={() =>
                        memberAction(() =>
                          apiFetch(`/groups/${group.id}/members/${m.user.id}`, {
                            method: "PATCH",
                            body: JSON.stringify({ role: memberIsAdmin ? "MEMBER" : "ADMIN" }),
                          })
                        )
                      }
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[var(--border-default)] px-2 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
                    >
                      {memberIsAdmin ? <ShieldOff className="h-3 w-3" /> : <Shield className="h-3 w-3" />}
                      <span className="hidden sm:inline">
                        {memberIsAdmin ? t("revokeAdmin") : t("makeAdmin")}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      title={t("removeMember")}
                      aria-label={t("removeMember")}
                      onClick={() => {
                        if (!window.confirm(t("removeConfirm", { name: m.user.name }))) return;
                        memberAction(() =>
                          apiFetch(`/groups/${group.id}/members/${m.user.id}`, { method: "DELETE" })
                        );
                      }}
                      className="inline-flex h-7 cursor-pointer items-center rounded border border-[var(--border-default)] px-2 text-[var(--text-muted)] hover:border-[var(--negative-border)] hover:text-[var(--negative)] disabled:opacity-50"
                    >
                      <UserMinus className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {membersMsg && <p className={`mt-3 ${msgClass(membersMsg)}`}>{membersMsg.text}</p>}
        <p className="mt-3 text-[11px] text-[var(--text-muted)]">{t("settleHint")}</p>
      </section>

      {/* Strefa zagrożenia */}
      <section className="rounded-lg border border-[var(--negative-border)] bg-[var(--bg-surface)] p-4">
        <h2 className={headingClass}>{t("dangerSection")}</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleLeave}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-xs text-[var(--text-primary)] hover:border-[var(--negative-border)] hover:text-[var(--negative)]"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t("leaveGroup")}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={handleDeleteGroup}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--negative-border)] px-3 text-xs text-[var(--negative)] hover:bg-[var(--negative-bg)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("deleteGroup")}
            </button>
          )}
        </div>
        {dangerMsg && <p className={`mt-3 ${msgClass(dangerMsg)}`}>{dangerMsg.text}</p>}
      </section>
    </div>
  );
}
