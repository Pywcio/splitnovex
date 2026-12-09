"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { Toggle } from "@/components/toggle";
import { useAuth } from "@/context/auth-context";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, apiFetch, AuthResponse, User } from "@/lib/api";
import { formatMoney } from "@/lib/money";

// ---------------------------------------------------------------------------
// Wspólne elementy
// ---------------------------------------------------------------------------

const inputClass =
  "h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none";
const primaryBtn =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-4 text-xs font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryBtn =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[var(--border-default)] px-3.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50";
const dangerBtn =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--negative)] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const labelClass = "mb-1.5 block text-xs font-medium text-[var(--text-secondary)]";

type Feedback = { type: "ok" | "err"; text: string } | null;

function Card({
  title,
  description,
  danger,
  children,
}: {
  title: string;
  description?: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`rounded-lg border bg-[var(--bg-surface)] ${
        danger ? "border-[var(--negative-border)]" : "border-[var(--border-default)]"
      }`}
    >
      <div className="border-b border-[var(--border-default)] px-4 py-3 sm:px-5">
        <h2 className={`text-sm font-semibold ${danger ? "text-[var(--negative-text)]" : "text-[var(--text-primary)]"}`}>
          {title}
        </h2>
        {description && <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>}
      </div>
      <div className="px-4 py-4 sm:px-5">{children}</div>
    </section>
  );
}

function FeedbackLine({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  return (
    <p
      role={feedback.type === "err" ? "alert" : "status"}
      className={`flex items-center gap-1.5 text-xs ${
        feedback.type === "ok" ? "text-[var(--positive)]" : "text-[var(--negative)]"
      }`}
    >
      {feedback.type === "ok" && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
      {feedback.text}
    </p>
  );
}

/** Tłumaczy błąd API na komunikat dla użytkownika. */
function useErrorText() {
  const t = useTranslations("settings");
  return (err: unknown): string => {
    if (err instanceof ApiError) {
      const detail = err.detail as { retry_after?: number } | null;
      switch (err.code) {
        case "WRONG_PASSWORD":
          return t("errWrongPassword");
        case "SAME_EMAIL":
          return t("errSameEmail");
        case "EMAIL_TAKEN":
          return t("errEmailTaken");
        case "INVALID_EMAIL":
          return t("errInvalidEmail");
        case "COOLDOWN":
          return t("errCooldown", { seconds: detail?.retry_after ?? 60 });
        case "NO_PENDING_CHANGE":
          return t("errNoPending");
        case "UNSETTLED_BALANCES":
          return t("errUnsettled");
      }
      if (err.status === 429) return t("errTooManyAttempts");
      if (err.status === 400) return t("errInvalidCode");
      if (err.status === 422) return t("errValidation");
    }
    return t("errGeneric");
  };
}

/** Odliczanie do ponownego wysłania kodu (60 s, jak limit w backendzie). */
function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return [left, setLeft] as const;
}

/** Krok „wpisz kod z maila” — wspólny dla e-maila, hasła i usuwania konta. */
function CodeStep({
  sentTo,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onResend,
  onCancel,
}: {
  sentTo: string;
  confirmLabel: string;
  danger?: boolean;
  busy: boolean;
  onConfirm: (code: string) => void;
  onResend: () => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations("settings");
  const [code, setCode] = useState("");
  const [left, setLeft] = useCountdown();

  useEffect(() => setLeft(60), [setLeft]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6) onConfirm(code);
      }}
      className="space-y-3"
    >
      <p className="flex items-start gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
        <Mail className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span>
          {t.rich("codeSent", {
            email: sentTo,
            b: (chunks) => <strong className="font-medium text-[var(--text-primary)]">{chunks}</strong>,
          })}
        </span>
      </p>
      <div>
        <label htmlFor="settings-code" className={labelClass}>
          {t("codeLabel")}
        </label>
        <input
          id="settings-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          className={`${inputClass} font-mono-num max-w-[11rem] text-center text-base tracking-[0.4em]`}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy || code.length !== 6} className={danger ? dangerBtn : primaryBtn}>
          {confirmLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={secondaryBtn}>
          {t("cancel")}
        </button>
        <button
          type="button"
          disabled={busy || left > 0}
          onClick={async () => {
            try {
              await onResend();
            } finally {
              setLeft(60);
            }
          }}
          className="ml-auto cursor-pointer text-xs text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60"
        >
          {left > 0 ? t("resendIn", { seconds: left }) : t("resend")}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Profil (nazwa)
// ---------------------------------------------------------------------------

export function ProfileSection() {
  const t = useTranslations("settings");
  const errorText = useErrorText();
  const { user, updateName } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  if (!user) return null;
  const trimmed = name.trim().replace(/\s+/g, " ");
  const unchanged = trimmed === user.name;

  return (
    <Card title={t("profileTitle")} description={t("profileDesc")}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setFeedback(null);
          try {
            await updateName(trimmed);
            setFeedback({ type: "ok", text: t("nameSaved") });
          } catch (err) {
            setFeedback({ type: "err", text: errorText(err) });
          } finally {
            setBusy(false);
          }
        }}
        className="space-y-3"
      >
        <div>
          <label htmlFor="settings-name" className={labelClass}>
            {t("nameLabel")}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="settings-name"
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFeedback(null);
              }}
              className={`${inputClass} sm:max-w-sm`}
            />
            <button type="submit" disabled={busy || unchanged || trimmed.length < 2} className={`${primaryBtn} h-10`}>
              {t("save")}
            </button>
          </div>
        </div>
        <FeedbackLine feedback={feedback} />
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Adres e-mail
// ---------------------------------------------------------------------------

export function EmailSection() {
  const t = useTranslations("settings");
  const errorText = useErrorText();
  const { user, replaceUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  if (!user) return null;
  const needsPassword = user.has_password !== false;

  async function start() {
    const res = await apiFetch<{ sent_to: string }>("/account/email/start", {
      method: "POST",
      body: JSON.stringify({ new_email: newEmail, current_password: needsPassword ? password : null }),
    });
    setSentTo(res.sent_to);
  }

  function reset() {
    setEditing(false);
    setSentTo(null);
    setNewEmail("");
    setPassword("");
  }

  return (
    <Card title={t("emailTitle")} description={t("emailDesc")}>
      <div className="space-y-3">
        {!editing && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm text-[var(--text-primary)]">{user.email}</p>
              {user.google_linked && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t("googleLinked")}</p>}
            </div>
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setFeedback(null);
              }}
              className={secondaryBtn}
            >
              {t("changeEmail")}
            </button>
          </div>
        )}

        {editing && !sentTo && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setFeedback(null);
              try {
                await start();
              } catch (err) {
                setFeedback({ type: "err", text: errorText(err) });
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-3"
          >
            <div>
              <label htmlFor="settings-new-email" className={labelClass}>
                {t("newEmailLabel")}
              </label>
              <input
                id="settings-new-email"
                type="email"
                required
                autoComplete="email"
                autoFocus
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className={`${inputClass} sm:max-w-sm`}
              />
            </div>
            {needsPassword && (
              <div>
                <label htmlFor="settings-email-password" className={labelClass}>
                  {t("currentPasswordLabel")}
                </label>
                <input
                  id="settings-email-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} sm:max-w-sm`}
                />
              </div>
            )}
            <p className="text-xs text-[var(--text-muted)]">{t("emailChangeHint")}</p>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className={primaryBtn}>
                {t("sendCode")}
              </button>
              <button type="button" onClick={reset} className={secondaryBtn}>
                {t("cancel")}
              </button>
            </div>
          </form>
        )}

        {editing && sentTo && (
          <CodeStep
            sentTo={sentTo}
            confirmLabel={t("confirmEmail")}
            busy={busy}
            onConfirm={async (code) => {
              setBusy(true);
              setFeedback(null);
              try {
                const updated = await apiFetch<User>("/account/email/confirm", {
                  method: "POST",
                  body: JSON.stringify({ code }),
                });
                replaceUser(updated);
                reset();
                setFeedback({ type: "ok", text: t("emailChanged") });
              } catch (err) {
                setFeedback({ type: "err", text: errorText(err) });
              } finally {
                setBusy(false);
              }
            }}
            onResend={async () => {
              setFeedback(null);
              try {
                await start();
              } catch (err) {
                setFeedback({ type: "err", text: errorText(err) });
              }
            }}
            onCancel={() => {
              apiFetch("/account/email/pending", { method: "DELETE" }).catch(() => {});
              reset();
            }}
          />
        )}
        <FeedbackLine feedback={feedback} />
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Hasło
// ---------------------------------------------------------------------------

export function PasswordSection() {
  const t = useTranslations("settings");
  const errorText = useErrorText();
  const { user, applyAuthResponse } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  if (!user) return null;
  const hasPassword = user.has_password !== false;
  const mismatch = repeat.length > 0 && next !== repeat;

  async function start() {
    const res = await apiFetch<{ sent_to: string }>("/account/password/start", {
      method: "POST",
      body: JSON.stringify({ current_password: hasPassword ? current : null, new_password: next }),
    });
    setSentTo(res.sent_to);
  }

  function reset() {
    setSentTo(null);
    setCurrent("");
    setNext("");
    setRepeat("");
  }

  return (
    <Card
      title={hasPassword ? t("passwordTitle") : t("setPasswordTitle")}
      description={hasPassword ? t("passwordDesc") : t("setPasswordDesc")}
    >
      <div className="space-y-3">
        {!sentTo && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (next !== repeat) {
                setFeedback({ type: "err", text: t("errPasswordMismatch") });
                return;
              }
              setBusy(true);
              setFeedback(null);
              try {
                await start();
              } catch (err) {
                setFeedback({ type: "err", text: errorText(err) });
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-3"
          >
            {/* Ukryte pole z e-mailem pomaga menedżerom haseł zapisać nowe hasło dla właściwego konta */}
            <input type="email" autoComplete="username" value={user.email} readOnly hidden />
            {hasPassword && (
              <div>
                <label htmlFor="settings-current-password" className={labelClass}>
                  {t("currentPasswordLabel")}
                </label>
                <input
                  id="settings-current-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={current}
                  onChange={(e) => setCurrent(e.target.value)}
                  className={`${inputClass} sm:max-w-sm`}
                />
              </div>
            )}
            <div className="grid gap-3 sm:max-w-sm">
              <div>
                <label htmlFor="settings-new-password" className={labelClass}>
                  {t("newPasswordLabel")}
                </label>
                <input
                  id="settings-new-password"
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                  className={inputClass}
                />
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">{t("passwordRule")}</p>
              </div>
              <div>
                <label htmlFor="settings-repeat-password" className={labelClass}>
                  {t("repeatPasswordLabel")}
                </label>
                <input
                  id="settings-repeat-password"
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                  aria-invalid={mismatch}
                  className={`${inputClass} ${mismatch ? "border-[var(--negative-border)]" : ""}`}
                />
                {mismatch && <p className="mt-1 text-[11px] text-[var(--negative)]">{t("errPasswordMismatch")}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={busy || mismatch} className={primaryBtn}>
                {hasPassword ? t("changePassword") : t("setPassword")}
              </button>
              {hasPassword && (
                <Link
                  href="/forgot-password"
                  className="text-xs text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
                >
                  {t("forgotPassword")}
                </Link>
              )}
            </div>
          </form>
        )}

        {sentTo && (
          <CodeStep
            sentTo={sentTo}
            confirmLabel={t("confirmPassword")}
            busy={busy}
            onConfirm={async (code) => {
              setBusy(true);
              setFeedback(null);
              try {
                const res = await apiFetch<AuthResponse>("/account/password/confirm", {
                  method: "POST",
                  body: JSON.stringify({ code }),
                });
                applyAuthResponse(res);
                reset();
                setFeedback({ type: "ok", text: t("passwordChanged") });
              } catch (err) {
                setFeedback({ type: "err", text: errorText(err) });
              } finally {
                setBusy(false);
              }
            }}
            onResend={async () => {
              setFeedback(null);
              try {
                await start();
              } catch (err) {
                setFeedback({ type: "err", text: errorText(err) });
              }
            }}
            onCancel={reset}
          />
        )}
        <FeedbackLine feedback={feedback} />
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Powiadomienia e-mail
// ---------------------------------------------------------------------------

type PrefKey =
  | "friend_requests"
  | "group_invitations"
  | "refund_requests"
  | "admin_expense_create"
  | "admin_expense_update"
  | "admin_expense_delete"
  | "admin_settlement_create"
  | "admin_settlement_delete"
  | "admin_member_add"
  | "admin_member_invite";
type Prefs = Record<PrefKey, boolean>;

const PREF_GROUPS: { title: "groupSocial" | "groupAdmin"; desc?: "groupAdminDesc"; keys: PrefKey[] }[] = [
  { title: "groupSocial", keys: ["friend_requests", "group_invitations", "refund_requests"] },
  {
    title: "groupAdmin",
    desc: "groupAdminDesc",
    keys: [
      "admin_expense_create",
      "admin_expense_update",
      "admin_expense_delete",
      "admin_settlement_create",
      "admin_settlement_delete",
      "admin_member_add",
      "admin_member_invite",
    ],
  },
];

export function NotificationsSection() {
  const t = useTranslations("settings");
  const tn = useTranslations("settings.notif");
  const errorText = useErrorText();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  useEffect(() => {
    apiFetch<Prefs>("/account/notifications")
      .then(setPrefs)
      .catch((err) => setFeedback({ type: "err", text: errorText(err) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(patch: Partial<Prefs>, savingKey: string) {
    if (!prefs) return;
    const previous = prefs;
    setPrefs({ ...prefs, ...patch }); // od razu w UI, cofamy przy błędzie
    setSaving(savingKey);
    setFeedback(null);
    try {
      setPrefs(await apiFetch<Prefs>("/account/notifications", { method: "PATCH", body: JSON.stringify(patch) }));
    } catch (err) {
      setPrefs(previous);
      setFeedback({ type: "err", text: errorText(err) });
    } finally {
      setSaving(null);
    }
  }

  return (
    <Card title={t("notificationsTitle")} description={t("notificationsDesc")}>
      {!prefs ? (
        <div className="space-y-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-9 animate-pulse rounded-md bg-[var(--bg-subtle)]" />
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {PREF_GROUPS.map((group) => {
            const allOn = group.keys.every((k) => prefs[k]);
            return (
              <div key={group.title}>
                <div className="mb-1 flex items-end justify-between gap-3">
                  <div>
                    <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                      {tn(group.title)}
                    </h3>
                    {group.desc && <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{tn(group.desc)}</p>}
                  </div>
                  {group.keys.length > 2 && (
                    <button
                      type="button"
                      disabled={saving !== null}
                      onClick={() =>
                        save(Object.fromEntries(group.keys.map((k) => [k, !allOn])) as Partial<Prefs>, group.title)
                      }
                      className="shrink-0 cursor-pointer text-xs text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {allOn ? tn("allOff") : tn("allOn")}
                    </button>
                  )}
                </div>
                <ul className="divide-y divide-[var(--border-default)]">
                  {group.keys.map((key) => (
                    <li key={key} className="flex items-center justify-between gap-4 py-2.5">
                      <div className="min-w-0">
                        <p className="text-sm text-[var(--text-primary)]">{tn(`${key}.label`)}</p>
                        <p className="text-xs text-[var(--text-secondary)]">{tn(`${key}.desc`)}</p>
                      </div>
                      <Toggle
                        checked={prefs[key]}
                        disabled={saving !== null}
                        label={tn(`${key}.label`)}
                        onChange={(value) => save({ [key]: value } as Partial<Prefs>, key)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <p className="text-xs text-[var(--text-muted)]">{t("securityEmailsNote")}</p>
          <FeedbackLine feedback={feedback} />
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Usunięcie konta
// ---------------------------------------------------------------------------

interface UnsettledGroup {
  id: string;
  name: string;
  currency: string;
  balance: number;
}

export function DeleteAccountSection() {
  const t = useTranslations("settings");
  const errorText = useErrorText();
  const { logout } = useAuth();
  const router = useRouter();
  const [stage, setStage] = useState<"idle" | "checking" | "blocked" | "confirm" | "code">("idle");
  const [unsettled, setUnsettled] = useState<UnsettledGroup[]>([]);
  const [understood, setUnderstood] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function check() {
    setStage("checking");
    setFeedback(null);
    try {
      const res = await apiFetch<{ can_delete: boolean; unsettled: UnsettledGroup[] }>("/account/deletion-check");
      setUnsettled(res.unsettled);
      setStage(res.can_delete ? "confirm" : "blocked");
    } catch (err) {
      setStage("idle");
      setFeedback({ type: "err", text: errorText(err) });
    }
  }

  async function sendCode() {
    const res = await apiFetch<{ sent_to: string }>("/account/delete/start", { method: "POST" });
    setSentTo(res.sent_to);
  }

  function handleUnsettled(err: unknown): boolean {
    if (err instanceof ApiError && err.code === "UNSETTLED_BALANCES") {
      const detail = err.detail as { groups?: UnsettledGroup[] };
      setUnsettled(detail.groups ?? []);
      setStage("blocked");
      return true;
    }
    return false;
  }

  return (
    <Card title={t("deleteTitle")} description={t("deleteDesc")} danger>
      <div className="space-y-3">
        {(stage === "idle" || stage === "checking") && (
          <button type="button" onClick={check} disabled={stage === "checking"} className={dangerBtn}>
            {t("deleteButton")}
          </button>
        )}

        {stage === "blocked" && (
          <div className="space-y-3">
            <p className="flex items-start gap-2 text-sm text-[var(--text-primary)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--negative)]" strokeWidth={1.75} />
              {t("deleteBlocked")}
            </p>
            <ul className="divide-y divide-[var(--border-default)] rounded-md border border-[var(--border-default)]">
              {unsettled.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/groups/${g.id}`}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="truncate text-[var(--text-primary)]">{g.name}</span>
                    <span
                      className={`font-mono-num shrink-0 text-xs ${
                        g.balance > 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"
                      }`}
                    >
                      {g.balance > 0 ? t("owedToYou") : t("youOwe")} {formatMoney(Math.abs(g.balance), g.currency)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setStage("idle")} className={secondaryBtn}>
              {t("close")}
            </button>
          </div>
        )}

        {stage === "confirm" && (
          <div className="space-y-3">
            <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--text-secondary)]">
              <li>{t("deleteConsequence1")}</li>
              <li>{t("deleteConsequence2")}</li>
              <li>{t("deleteConsequence3")}</li>
              <li>{t("deleteConsequence4")}</li>
            </ul>
            <label className="flex cursor-pointer items-start gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={understood}
                onChange={(e) => setUnderstood(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 cursor-pointer accent-[var(--negative)]"
              />
              {t("deleteUnderstand")}
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!understood || busy}
                onClick={async () => {
                  setBusy(true);
                  setFeedback(null);
                  try {
                    await sendCode();
                    setStage("code");
                  } catch (err) {
                    if (!handleUnsettled(err)) setFeedback({ type: "err", text: errorText(err) });
                  } finally {
                    setBusy(false);
                  }
                }}
                className={dangerBtn}
              >
                {t("sendCode")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStage("idle");
                  setUnderstood(false);
                }}
                className={secondaryBtn}
              >
                {t("cancel")}
              </button>
            </div>
          </div>
        )}

        {stage === "code" && (
          <CodeStep
            sentTo={sentTo}
            confirmLabel={t("deleteForever")}
            danger
            busy={busy}
            onConfirm={async (code) => {
              setBusy(true);
              setFeedback(null);
              try {
                await apiFetch("/account/delete/confirm", { method: "POST", body: JSON.stringify({ code }) });
                logout();
                router.replace("/login?deleted=1");
              } catch (err) {
                if (!handleUnsettled(err)) setFeedback({ type: "err", text: errorText(err) });
                setBusy(false);
              }
            }}
            onResend={async () => {
              setFeedback(null);
              try {
                await sendCode();
              } catch (err) {
                if (!handleUnsettled(err)) setFeedback({ type: "err", text: errorText(err) });
              }
            }}
            onCancel={() => {
              setStage("idle");
              setUnderstood(false);
            }}
          />
        )}
        <FeedbackLine feedback={feedback} />
      </div>
    </Card>
  );
}
