"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Ban, Check, ChevronRight, Download, KeyRound, Mail, MailCheck, MailWarning, Pencil, Search, ShieldCheck, ShieldMinus, ShieldPlus, Trash2, Unlock, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Toggle } from "@/components/toggle";
import { ApiError, apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { AdminGroupDetail, AdminLoginEvent, AdminUserDetail, AdminUserItem, AdminUserList } from "@/lib/types";

const PAGE_SIZE = 50;

const card = "rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]";
const btn =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-40";
const dangerBtn =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--negative-border)] px-3 text-xs font-medium text-[var(--negative)] hover:bg-[var(--negative-bg)] disabled:cursor-not-allowed disabled:opacity-40";
const input =
  "h-9 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none";

/** Kolorowe znaczniki stanu konta */
function StatusBadges({ u }: { u: AdminUserItem }) {
  const t = useTranslations("admin");
  const badge = (cls: string, text: string) => (
    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${cls}`}>{text}</span>
  );
  return (
    <span className="inline-flex flex-wrap gap-1">
      {u.is_deleted && badge("border-[var(--border-default)] text-[var(--text-muted)]", t("badgeDeleted"))}
      {u.is_superadmin && badge("border-[var(--border-strong)] text-[var(--text-primary)]", t("badgeSuperadmin"))}
      {u.is_blocked && badge("border-[var(--negative-border)] text-[var(--negative)]", t("badgeBlocked"))}
      {u.must_change_password && badge("border-[var(--warning-border)] text-[var(--warning)]", t("badgePasswordChange"))}
      {!u.is_email_verified && badge("border-[var(--border-default)] text-[var(--text-muted)]", t("badgeUnverified"))}
    </span>
  );
}

function errorText(t: ReturnType<typeof useTranslations>, err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "TARGET_IS_SUPERADMIN") return t("errSuperadmin");
    if (err.code === "BALANCE_NOT_SETTLED") return t("errBalance");
    if (err.code === "LAST_MEMBER") return t("errLastMember");
    if (err.code === "LAST_ADMIN") return t("errLastAdmin");
    if (err.code === "ACCOUNT_DELETED") return t("errAccountDeleted");
    if (err.status === 422) return t("errNameInvalid");
  }
  return t("errGeneric");
}

/* ------------------------------------------------------------------ lista */

export function AdminUserListView({ onOpenUser }: { onOpenUser: (id: string) => void }) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [data, setData] = useState<AdminUserList | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(
    (q: string, offset: number) =>
      apiFetch<AdminUserList>(
        `/admin/users?q=${encodeURIComponent(q)}&offset=${offset}&limit=${PAGE_SIZE}`
      ),
    []
  );

  // Wyszukiwanie z opóźnieniem 300 ms, żeby nie strzelać zapytaniem przy każdej literze
  useEffect(() => {
    const id = setTimeout(() => {
      fetchPage(query, 0)
        .then(setData)
        .catch(() => setData({ total: 0, items: [] }));
    }, 300);
    return () => clearTimeout(id);
  }, [query, fetchPage]);

  async function loadMore() {
    if (!data) return;
    setLoadingMore(true);
    try {
      const next = await fetchPage(query, data.items.length);
      setData({ total: next.total, items: [...data.items, ...next.items] });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] px-4 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {t("usersTitle")} {data && <span className="font-mono-num">({data.total})</span>}
        </h2>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className={`${input} pl-8`}
          />
        </div>
      </div>

      {data === null ? (
        <div className="h-24 animate-pulse" />
      ) : data.items.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-[var(--text-secondary)]">{t("noUsers")}</p>
      ) : (
        <div className="divide-y divide-[var(--border-default)]">
          {data.items.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => onOpenUser(u.id)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                  <span className="truncate">{u.name}</span>
                  <StatusBadges u={u} />
                </p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">{u.email}</p>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-[11px] text-[var(--text-secondary)]">
                <span className="hidden sm:inline">{t("groupsCount", { count: u.groups_count })}</span>
                <span className="hidden md:inline">{new Date(u.created_at).toLocaleDateString(locale)}</span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </div>
            </button>
          ))}
        </div>
      )}

      {data && data.items.length < data.total && (
        <div className="border-t border-[var(--border-default)] p-3 text-center">
          <button type="button" onClick={loadMore} disabled={loadingMore} className={btn}>
            {t("loadMore")}
          </button>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ profil */

export function AdminUserView({
  userId,
  onBack,
  onOpenGroup,
}: {
  userId: string;
  onBack: () => void;
  onOpenGroup: (id: string) => void;
}) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [mailOpen, setMailOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");

  const load = useCallback(async () => {
    setUser(await apiFetch<AdminUserDetail>(`/admin/users/${userId}`));
  }, [userId]);

  useEffect(() => {
    load().catch(() => setMsg({ type: "err", text: t("errGeneric") }));
  }, [load, t]);

  async function action(path: string, confirmKey: string | null, okKey: string) {
    if (confirmKey && !window.confirm(t(confirmKey, { email: user?.email ?? "" }))) return;
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/admin/users/${userId}/${path}`, { method: "POST" });
      await load();
      setMsg({ type: "ok", text: t(okKey) });
    } catch (err) {
      setMsg({ type: "err", text: errorText(t, err) });
    } finally {
      setBusy(false);
    }
  }

  /** Wszystkie dane użytkownika jako plik JSON (np. na żądanie organów ścigania) */
  async function exportData() {
    if (!window.confirm(t("confirmExport", { email: user?.email ?? "" }))) return;
    setBusy(true);
    setMsg(null);
    try {
      const data = await apiFetch<unknown>(`/admin/users/${userId}/export`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
      a.href = url;
      a.download = `splitnovex-user-${userId}-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg({ type: "ok", text: t("okExported") });
    } catch (err) {
      setMsg({ type: "err", text: errorText(t, err) });
    } finally {
      setBusy(false);
    }
  }

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    const name = nameDraft.trim().replace(/\s+/g, " ");
    if (!user || name === user.name) {
      setEditingName(false);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/admin/users/${userId}/name`, { method: "PATCH", body: JSON.stringify({ name }) });
      await load();
      setEditingName(false);
      setMsg({ type: "ok", text: t("okRenamed") });
    } catch (err) {
      setMsg({ type: "err", text: errorText(t, err) });
    } finally {
      setBusy(false);
    }
  }

  async function sendMail(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/admin/users/${userId}/email`, {
        method: "POST",
        body: JSON.stringify({ subject, message }),
      });
      setSubject("");
      setMessage("");
      setMailOpen(false);
      setMsg({ type: "ok", text: t("okEmail") });
    } catch (err) {
      setMsg({ type: "err", text: errorText(t, err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
        <ArrowLeft className="h-3.5 w-3.5" />
        {t("back")}
      </button>

      {msg && (
        <p
          className={`rounded-md border px-3 py-2 text-xs ${
            msg.type === "ok"
              ? "border-[var(--positive-border)] text-[var(--positive)]"
              : "border-[var(--negative-border)] bg-[var(--negative-bg)] text-[var(--negative-text)]"
          }`}
        >
          {msg.text}
        </p>
      )}

      {!user ? (
        <div className={`${card} h-40 animate-pulse`} />
      ) : (
        <>
          <section className={`${card} p-4`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                {editingName ? (
                  <form onSubmit={saveName} className="flex max-w-md items-center gap-1.5">
                    <input
                      autoFocus
                      required
                      minLength={2}
                      maxLength={100}
                      value={nameDraft}
                      aria-label={t("nameLabel")}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setEditingName(false);
                      }}
                      className={`${input} h-9 text-sm font-semibold`}
                    />
                    <button
                      type="submit"
                      disabled={busy || nameDraft.trim().length < 2}
                      title={t("save")}
                      aria-label={t("save")}
                      className={`${btn} h-9 shrink-0`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      title={t("cancel")}
                      aria-label={t("cancel")}
                      className={`${btn} h-9 shrink-0`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                    {user.name}
                    {!user.is_deleted && (
                      <button
                        type="button"
                        onClick={() => {
                          setNameDraft(user.name);
                          setEditingName(true);
                          setMsg(null);
                        }}
                        title={t("rename")}
                        aria-label={t("rename")}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <StatusBadges u={user} />
                  </h2>
                )}
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{user.email}</p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-[11px] sm:grid-cols-4">
              {[
                [t("fCreated"), new Date(user.created_at).toLocaleString(locale)],
                [t("fLocale"), user.locale.toUpperCase()],
                [t("fVerified"), user.is_email_verified ? t("yes") : t("no")],
                [t("fGroups"), String(user.groups_count)],
                [
                  t("fTerms"),
                  user.terms_accepted_at
                    ? t("termsAcceptedOn", {
                        date: new Date(user.terms_accepted_at).toLocaleString(locale),
                        version: user.terms_version ?? "?",
                      })
                    : t("termsNotAccepted"),
                ],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[var(--text-muted)]">{k}</dt>
                  <dd className="mt-0.5 text-[var(--text-primary)]">{v}</dd>
                </div>
              ))}
            </dl>

            {!user.is_superadmin && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-default)] pt-4">
                {user.is_blocked ? (
                  <button type="button" disabled={busy} onClick={() => action("unblock", null, "okUnblocked")} className={btn}>
                    <Unlock className="h-3.5 w-3.5" /> {t("unblock")}
                  </button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => action("block", "confirmBlock", "okBlocked")} className={dangerBtn}>
                    <Ban className="h-3.5 w-3.5" /> {t("block")}
                  </button>
                )}
                {user.must_change_password ? (
                  <button type="button" disabled={busy} onClick={() => action("cancel-password-change", null, "okCancelChange")} className={btn}>
                    <ShieldCheck className="h-3.5 w-3.5" /> {t("cancelPasswordChange")}
                  </button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => action("force-password-change", "confirmForce", "okForced")} className={btn}>
                    <KeyRound className="h-3.5 w-3.5" /> {t("forcePasswordChange")}
                  </button>
                )}
                {!user.is_deleted &&
                  (user.is_email_verified ? (
                    <button type="button" disabled={busy} onClick={() => action("force-email-verification", "confirmForceVerify", "okForcedVerify")} className={btn}>
                      <MailWarning className="h-3.5 w-3.5" /> {t("forceEmailVerification")}
                    </button>
                  ) : (
                    <>
                      <button type="button" disabled={busy} onClick={() => action("force-email-verification", null, "okResentVerify")} className={btn}>
                        <MailWarning className="h-3.5 w-3.5" /> {t("resendVerification")}
                      </button>
                      <button type="button" disabled={busy} onClick={() => action("mark-email-verified", "confirmMarkVerified", "okMarkedVerified")} className={btn}>
                        <MailCheck className="h-3.5 w-3.5" /> {t("markEmailVerified")}
                      </button>
                    </>
                  ))}
                <button type="button" disabled={busy} onClick={() => setMailOpen((v) => !v)} className={btn}>
                  <Mail className="h-3.5 w-3.5" /> {t("sendEmail")}
                </button>
                <button type="button" disabled={busy} onClick={exportData} className={btn}>
                  <Download className="h-3.5 w-3.5" /> {t("exportData")}
                </button>
              </div>
            )}

            {mailOpen && (
              <form onSubmit={sendMail} className="mt-4 space-y-2 border-t border-[var(--border-default)] pt-4">
                <input
                  required
                  maxLength={150}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={t("emailSubject")}
                  className={input}
                />
                <textarea
                  required
                  maxLength={5000}
                  rows={6}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={t("emailMessage")}
                  className={`${input} h-auto py-2`}
                />
                <p className="text-[11px] text-[var(--text-muted)]">{t("emailHint")}</p>
                <button type="submit" disabled={busy} className={btn}>
                  <Mail className="h-3.5 w-3.5" /> {t("emailSend")}
                </button>
              </form>
            )}
          </section>

          <section className={card}>
            <h3 className="border-b border-[var(--border-default)] px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("userGroupsTitle")}
            </h3>
            {user.groups.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[var(--text-secondary)]">{t("noGroups")}</p>
            ) : (
              <div className="divide-y divide-[var(--border-default)]">
                {user.groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onOpenGroup(g.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[var(--text-primary)]">{g.name}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {g.role === "ADMIN" ? t("roleAdmin") : t("roleMember")} · {t("membersCount", { count: g.members_count })}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`font-mono-num text-xs ${
                          g.balance > 0 ? "text-[var(--positive)]" : g.balance < 0 ? "text-[var(--negative)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {formatMoney(g.balance, g.currency, true)}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <LoginHistory events={user.login_events ?? []} />
        </>
      )}
    </div>
  );
}

/** Krótki opis urządzenia z User-Agenta (pełny w podpowiedzi po najechaniu) */
function deviceLabel(ua: string | null): string {
  if (!ua) return "—";
  const browser =
    /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" :
    /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os =
    /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" :
    /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  if (!browser && !os) return ua.slice(0, 40);
  return [browser, os].filter(Boolean).join(" · ");
}

const LOGIN_EVENT_KEYS = ["REGISTER", "REGISTER_GOOGLE", "LOGIN", "LOGIN_GOOGLE", "LOGIN_FAILED", "LOGIN_DENIED"] as const;

function LoginHistory({ events }: { events: AdminLoginEvent[] }) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? events : events.slice(0, 10);
  return (
    <section className={card}>
      <div className="border-b border-[var(--border-default)] px-4 py-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">{t("loginsTitle")}</h3>
        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{t("loginsHint")}</p>
      </div>
      {events.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-[var(--text-secondary)]">{t("loginsEmpty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2 font-medium">{t("loginsWhen")}</th>
                <th className="px-4 py-2 font-medium">{t("loginsEvent")}</th>
                <th className="px-4 py-2 font-medium">{t("loginsIp")}</th>
                <th className="px-4 py-2 font-medium">{t("loginsDevice")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {shown.map((e, i) => {
                const bad = e.event === "LOGIN_FAILED" || e.event === "LOGIN_DENIED";
                const key = (LOGIN_EVENT_KEYS as readonly string[]).includes(e.event) ? `ev_${e.event}` : null;
                return (
                  <tr key={i}>
                    <td className="font-mono-num whitespace-nowrap px-4 py-2 text-[var(--text-secondary)]">
                      {new Date(e.created_at).toLocaleString(locale)}
                    </td>
                    <td className={`whitespace-nowrap px-4 py-2 ${bad ? "text-[var(--negative)]" : "text-[var(--text-primary)]"}`}>
                      {key ? t(key) : e.event}
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-4 py-2 text-[var(--text-primary)] select-all">{e.ip ?? "—"}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-[var(--text-secondary)]" title={e.user_agent ?? undefined}>
                      {deviceLabel(e.user_agent)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {events.length > 10 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="w-full cursor-pointer border-t border-[var(--border-default)] px-4 py-2.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {showAll ? t("loginsLess") : t("loginsMore", { count: events.length })}
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ grupa */

export function AdminGroupView({
  groupId,
  onBack,
  onOpenUser,
}: {
  groupId: string;
  onBack: () => void;
  onOpenUser: (id: string) => void;
}) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const [group, setGroup] = useState<AdminGroupDetail | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<AdminGroupDetail>(`/admin/groups/${groupId}`)
      .then(setGroup)
      .catch(() => setError(t("errGeneric")));
  }, [groupId, t]);

  /** Wspólna obsługa zmian w grupie: blokada przycisku, błąd, odświeżenie widoku */
  async function mutate(key: string, path: string, method: "PATCH" | "DELETE", body?: object) {
    setBusyId(key);
    setError(null);
    try {
      setGroup(
        await apiFetch<AdminGroupDetail>(`/admin/groups/${groupId}${path}`, {
          method,
          body: body ? JSON.stringify(body) : undefined,
        })
      );
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusyId(null);
    }
  }

  function toggleRole(m: AdminGroupDetail["members"][number]) {
    if (!group) return;
    const makeAdmin = m.role !== "ADMIN";
    const key = makeAdmin ? "confirmMakeAdmin" : "confirmRevokeAdmin";
    if (!window.confirm(t(key, { name: m.name, group: group.name }))) return;
    mutate(`role-${m.id}`, `/members/${m.id}`, "PATCH", { role: makeAdmin ? "ADMIN" : "MEMBER" });
  }

  function setFlag(field: "only_admin_can_invite" | "only_admin_can_edit_expenses", value: boolean) {
    mutate(`flag-${field}`, "/settings", "PATCH", { [field]: value });
  }

  async function remove(m: AdminGroupDetail["members"][number]) {
    if (!group || !window.confirm(t("confirmRemove", { name: m.name, group: group.name }))) return;
    await mutate(`remove-${m.id}`, `/members/${m.id}`, "DELETE");
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
        <ArrowLeft className="h-3.5 w-3.5" />
        {t("back")}
      </button>

      {error && (
        <p className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2 text-xs text-[var(--negative-text)]">
          {error}
        </p>
      )}

      {!group ? (
        <div className={`${card} h-40 animate-pulse`} />
      ) : (
        <section className={card}>
          <div className="border-b border-[var(--border-default)] px-4 py-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{group.name}</h2>
            {group.description && <p className="text-xs text-[var(--text-secondary)]">{group.description}</p>}
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              {group.currency} · {t("expensesCount", { count: group.expenses_count })} ·{" "}
              {new Date(group.created_at).toLocaleDateString(locale)}
            </p>
          </div>
          <div className="space-y-3 border-b border-[var(--border-default)] px-4 py-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("permissionsTitle")}
            </h3>
            {(
              [
                ["only_admin_can_invite", "permInvite", "permInviteDesc"],
                ["only_admin_can_edit_expenses", "permEdit", "permEditDesc"],
              ] as const
            ).map(([field, label, desc]) => (
              <div key={field} className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{t(label)}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">{t(desc)}</p>
                </div>
                <Toggle
                  checked={group[field]}
                  disabled={busyId === `flag-${field}`}
                  onChange={(v) => setFlag(field, v)}
                  label={t(label)}
                />
              </div>
            ))}
          </div>
          <p className="border-b border-[var(--border-default)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
            {t("removeHint")} {t("roleHint")}
          </p>
          <div className="divide-y divide-[var(--border-default)]">
            {group.members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <button type="button" onClick={() => onOpenUser(m.id)} className="min-w-0 cursor-pointer text-left">
                  <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--text-primary)] hover:underline">
                    {m.name}
                    {m.role === "ADMIN" && (
                      <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                        {t("roleAdmin")}
                      </span>
                    )}
                    {m.is_blocked && (
                      <span className="rounded border border-[var(--negative-border)] px-1.5 py-0.5 text-[10px] text-[var(--negative)]">
                        {t("badgeBlocked")}
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">{m.email}</p>
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`font-mono-num mr-1 text-xs ${
                      m.balance > 0 ? "text-[var(--positive)]" : m.balance < 0 ? "text-[var(--negative)]" : "text-[var(--text-muted)]"
                    }`}
                  >
                    {formatMoney(m.balance, group.currency, true)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleRole(m)}
                    disabled={busyId === `role-${m.id}`}
                    title={m.role === "ADMIN" ? t("revokeAdmin") : t("makeAdmin")}
                    className={btn}
                  >
                    {m.role === "ADMIN" ? <ShieldMinus className="h-3.5 w-3.5" /> : <ShieldPlus className="h-3.5 w-3.5" />}
                    <span className="hidden sm:inline">{m.role === "ADMIN" ? t("revokeAdmin") : t("makeAdmin")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(m)}
                    disabled={busyId === `remove-${m.id}` || m.balance !== 0 || group.members.length < 2}
                    title={m.balance !== 0 ? t("errBalance") : t("removeMember")}
                    aria-label={t("removeMember")}
                    className={dangerBtn}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
