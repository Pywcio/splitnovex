"use client";

import { useState } from "react";
import { QrCode, Smartphone, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { ApiError, apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { formatAccount, formatPhone, normalizeAccount, normalizePhone } from "@/lib/refund";
import { SuggestedTransfer } from "@/lib/types";

const inputCls =
  "font-mono-num h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none";

function Shell({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  const t = useTranslations("expenses");
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--overlay)] p-0 sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-t-xl border border-[var(--border-default)] bg-[var(--bg-surface)] sm:rounded-lg">
        <div className="flex items-start justify-between border-b border-[var(--border-default)] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={t("cancel")} className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 p-5">{children}</div>
      </div>
    </div>
  );
}

function MethodCheckbox({ checked, onChange, kind }: { checked: boolean; onChange: (v: boolean) => void; kind: "qr" | "blik" }) {
  const t = useTranslations("expenses");
  const Icon = kind === "qr" ? QrCode : Smartphone;
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--text-primary)]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 cursor-pointer accent-[var(--accent-primary)]" />
      <Icon className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
      {t(kind === "qr" ? "refundQr" : "refundBlik")}
    </label>
  );
}

function Actions({ busy, label, onClose }: { busy: boolean; label: string; onClose: () => void }) {
  const t = useTranslations("expenses");
  return (
    <div className="flex justify-end gap-2 border-t border-[var(--border-default)] pt-4">
      <button type="button" onClick={onClose} className="h-9 cursor-pointer rounded-md border border-[var(--border-default)] px-4 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
        {t("cancel")}
      </button>
      <button type="submit" disabled={busy} className="h-9 cursor-pointer rounded-md bg-[var(--accent-primary)] px-4 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50">
        {label}
      </button>
    </div>
  );
}

function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2 text-xs text-[var(--negative-text)]">
      {text}
    </p>
  );
}

/** Dłużnik: „Poproś o dane do zwrotu” — wybiera preferowaną formę, wierzyciel dostaje maila */
export function AskRefundModal({
  groupId,
  transfer,
  currency,
  onClose,
  onSent,
}: {
  groupId: string;
  transfer: SuggestedTransfer;
  currency: string;
  onClose: () => void;
  onSent: () => Promise<void>;
}) {
  const t = useTranslations("expenses");
  const [qr, setQr] = useState(false);
  const [blik, setBlik] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!qr && !blik) {
      setError(t("askPickMethod"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/groups/${groupId}/refund-requests`, {
        method: "POST",
        body: JSON.stringify({ to_user_id: transfer.to_user.id, methods: { qr, blik } }),
      });
      await onSent();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "COOLDOWN") setError(t("askCooldown"));
      else if (err instanceof ApiError && err.code === "DETAILS_AVAILABLE") {
        await onSent();
        onClose();
      } else setError(t("askError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      title={t("askTitle")}
      subtitle={t("askSubtitle", { name: transfer.to_user.name, amount: formatMoney(transfer.amount, currency) })}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-[var(--text-secondary)]">{t("askPrefer")}</p>
        <div className="space-y-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
          <MethodCheckbox kind="qr" checked={qr} onChange={setQr} />
          <MethodCheckbox kind="blik" checked={blik} onChange={setBlik} />
        </div>
        <p className="text-[11px] text-[var(--text-muted)]">{t("askHint", { name: transfer.to_user.name })}</p>
        <ErrorBox text={error} />
        <Actions busy={busy} label={t("askSend")} onClose={onClose} />
      </form>
    </Shell>
  );
}

/** Wierzyciel: „Podaj dane do zwrotu” — zapisują się przy wszystkich jego wydatkach w grupie */
export function ProvideRefundModal({
  groupId,
  requestedQr,
  requestedBlik,
  requesters,
  onClose,
  onSaved,
}: {
  groupId: string;
  requestedQr: boolean;
  requestedBlik: boolean;
  /** Imiona osób, które poprosiły (do podpisu) */
  requesters: string[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("expenses");
  // Domyślnie zaznaczone to, o co proszono (bez próśb — obie opcje do wyboru)
  const [qr, setQr] = useState(requestedQr || (!requestedQr && !requestedBlik));
  const [blik, setBlik] = useState(requestedBlik);
  const [account, setAccount] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const acc = qr ? normalizeAccount(account) : null;
    const tel = blik ? normalizePhone(phone) : null;
    if (qr && !acc) return setError(t("errAccount"));
    if (blik && !tel) return setError(t("errPhone"));
    if (!acc && !tel) return setError(t("askPickMethod"));
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/groups/${groupId}/refund-details`, {
        method: "PUT",
        body: JSON.stringify({ account: acc, blik_phone: tel }),
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError && err.code === "NO_OWN_EXPENSE" ? t("provideNoExpense") : t("askError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      title={t("provideTitle")}
      subtitle={requesters.length ? t("provideAskedBy", { names: requesters.join(", ") }) : undefined}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
          <MethodCheckbox kind="qr" checked={qr} onChange={setQr} />
          {qr && (
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              aria-label={t("refundAccountLabel")}
              placeholder={t("refundAccountPlaceholder")}
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              onBlur={() => {
                const n = normalizeAccount(account);
                if (n) setAccount(formatAccount(n));
              }}
              className={inputCls}
            />
          )}
          <MethodCheckbox kind="blik" checked={blik} onChange={setBlik} />
          {blik && (
            <input
              type="tel"
              autoComplete="tel"
              aria-label={t("refundPhoneLabel")}
              placeholder="+48 600 123 456"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => {
                const n = normalizePhone(phone);
                if (n) setPhone(formatPhone(n));
              }}
              className={inputCls}
            />
          )}
        </div>
        <p className="text-[11px] text-[var(--text-muted)]">{t("provideHint")}</p>
        <ErrorBox text={error} />
        <Actions busy={busy} label={t("provideSave")} onClose={onClose} />
      </form>
    </Shell>
  );
}
