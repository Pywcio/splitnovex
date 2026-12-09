"use client";

import { useState } from "react";
import { ArrowRight, Banknote, Check, Clock, MessageSquareMore, Trash2, WalletCards } from "lucide-react";
import { useTranslations } from "next-intl";
import { ApiError, apiFetch, isPendingApproval } from "@/lib/api";
import type { RequestNotice } from "@/components/request-notice";
import { RefundModal } from "@/components/refund-modal";
import { AskRefundModal, ProvideRefundModal } from "@/components/refund-request-modals";
import { formatMoney } from "@/lib/money";
import { ExpenseItem, GroupBalances, SuggestedTransfer } from "@/lib/types";

interface BalancesPanelProps {
  groupId: string;
  balances: GroupBalances;
  onUpdated: () => Promise<void>;
  onNotice?: (notice: RequestNotice) => void;
  /** Spłaty członka trafiają do admina jako prośby */
  needsApproval?: boolean;
  /** Wydatki grupy — stąd bierzemy dane do zwrotu (rachunek / BLIK) podane przez płacącego */
  expenses?: ExpenseItem[];
  currentUserId?: string;
  groupName?: string;
}

export function BalancesPanel({
  groupId,
  balances,
  onUpdated,
  onNotice,
  needsApproval = false,
  expenses = [],
  currentUserId,
  groupName = "",
}: BalancesPanelProps) {
  const t = useTranslations("expenses");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [refundFor, setRefundFor] = useState<SuggestedTransfer | null>(null);
  const [askFor, setAskFor] = useState<SuggestedTransfer | null>(null);
  const [provideOpen, setProvideOpen] = useState(false);

  const requests = balances.refund_requests ?? [];
  /** Prośby skierowane do mnie (ktoś chce mi oddać pieniądze i czeka na moje dane) */
  const askedOfMe = requests.filter((r) => r.recipient.id === currentUserId);
  /** Moja ostatnia prośba do danej osoby — przycisk jest nieaktywny przez 24 h */
  function myRequestTo(userId: string) {
    const r = requests.find((x) => x.requester.id === currentUserId && x.recipient.id === userId);
    if (!r) return null;
    const until = new Date(r.created_at).getTime() + 24 * 3600 * 1000;
    return until > Date.now() ? r : null;
  }
  function methodsText(qr: boolean, blik: boolean) {
    return [qr && t("refundQr"), blik && t("refundBlik")].filter(Boolean).join(" / ");
  }

  /** Najświeższe dane do zwrotu, jakie dana osoba podała przy swoim wydatku (lista: od najnowszych) */
  function refundDetailsOf(userId: string) {
    if (balances.currency !== "PLN") return null;
    const e = expenses.find((x) => x.paid_by.id === userId && (x.refund_account || x.refund_blik_phone));
    return e ? { account: e.refund_account ?? null, blikPhone: e.refund_blik_phone ?? null } : null;
  }

  async function handleMarkPaid(tr: SuggestedTransfer) {
    const key = `${tr.from_user.id}-${tr.to_user.id}`;
    setBusyKey(key);
    try {
      const res = await apiFetch<unknown>(`/groups/${groupId}/settlements`, {
        method: "POST",
        body: JSON.stringify({
          from_user_id: tr.from_user.id,
          to_user_id: tr.to_user.id,
          amount: tr.amount,
        }),
      });
      await onUpdated();
      setRefundFor(null);
      if (isPendingApproval(res)) onNotice?.("pending");
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_EXISTS") onNotice?.("exists");
      else throw err;
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUndoSettlement(id: string) {
    setBusyKey(id);
    try {
      const res = await apiFetch<unknown>(`/groups/${groupId}/settlements/${id}`, {
        method: "DELETE",
      });
      await onUpdated();
      if (isPendingApproval(res)) onNotice?.("pending");
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_EXISTS") onNotice?.("exists");
      else throw err;
    } finally {
      setBusyKey(null);
    }
  }

  const refundDetails = refundFor ? refundDetailsOf(refundFor.to_user.id) : null;

  return (
    <div className="space-y-6">
      {refundFor && refundDetails && (
        <RefundModal
          transfer={refundFor}
          currency={balances.currency}
          account={refundDetails.account}
          blikPhone={refundDetails.blikPhone}
          groupName={groupName}
          busy={busyKey === `${refundFor.from_user.id}-${refundFor.to_user.id}`}
          markLabel={t(needsApproval ? "requestMarkPaid" : "markPaid")}
          onMarkPaid={() => handleMarkPaid(refundFor)}
          onClose={() => setRefundFor(null)}
        />
      )}
      {askFor && (
        <AskRefundModal
          groupId={groupId}
          transfer={askFor}
          currency={balances.currency}
          onClose={() => setAskFor(null)}
          onSent={onUpdated}
        />
      )}
      {provideOpen && (
        <ProvideRefundModal
          groupId={groupId}
          requestedQr={askedOfMe.some((r) => r.wants_qr)}
          requestedBlik={askedOfMe.some((r) => r.wants_blik)}
          requesters={askedOfMe.map((r) => r.requester.name)}
          onClose={() => setProvideOpen(false)}
          onSaved={onUpdated}
        />
      )}
      {/* Kto komu ma przelać */}
      <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border-default)] px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {t("transfersTitle")}
          </h2>
        </div>

        {balances.transfers.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-[var(--positive)]">
            {t("allSettled")}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-default)]">
            {balances.transfers.map((tr) => {
              const key = `${tr.from_user.id}-${tr.to_user.id}`;
              // Przyciski zwrotu widzi tylko osoba, która ma oddać pieniądze (i tylko w PLN):
              // „Zwróć”, gdy odbiorca podał dane; „Poproś o dane”, gdy nie podał
              const iOwe = tr.from_user.id === currentUserId && balances.currency === "PLN";
              const canRefund = iOwe && refundDetailsOf(tr.to_user.id) !== null;
              const canAsk = iOwe && !canRefund;
              const pendingAsk = canAsk ? myRequestTo(tr.to_user.id) : null;
              // Ktoś jest winien MNIE, a ja nie podałem danych — mogę je podać (zwłaszcza gdy prosi)
              const owedToMe =
                tr.to_user.id === currentUserId && balances.currency === "PLN" && refundDetailsOf(tr.to_user.id) === null;
              const askFromThis = owedToMe ? askedOfMe.find((r) => r.requester.id === tr.from_user.id) : undefined;
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-[var(--text-primary)]">
                        {tr.from_user.name}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-medium text-[var(--text-primary)]">
                        {tr.to_user.name}
                      </span>
                    </div>
                    {askFromThis && (
                      <p className="text-[11px] text-[var(--warning)]">
                        {t("askedOfMe", { name: tr.from_user.name, methods: methodsText(askFromThis.wants_qr, askFromThis.wants_blik) })}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                      {formatMoney(tr.amount, balances.currency)}
                    </span>
                    {canAsk &&
                      (pendingAsk ? (
                        <span
                          title={t("askPendingTitle", { methods: methodsText(pendingAsk.wants_qr, pendingAsk.wants_blik) })}
                          className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-default)] px-2.5 text-[11px] text-[var(--text-muted)]"
                        >
                          <Clock className="h-3 w-3" />
                          {t("askPending")}
                        </span>
                      ) : (
                        <button
                          onClick={() => setAskFor(tr)}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[var(--border-strong)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
                        >
                          <MessageSquareMore className="h-3 w-3" />
                          {t("askButton")}
                        </button>
                      ))}
                    {owedToMe && (
                      <button
                        onClick={() => setProvideOpen(true)}
                        className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded px-2.5 text-[11px] font-medium transition-opacity hover:opacity-90 ${
                          askFromThis
                            ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                            : "border border-[var(--border-default)] text-[var(--text-secondary)]"
                        }`}
                      >
                        <WalletCards className="h-3 w-3" />
                        {t("provideButton")}
                      </button>
                    )}
                    {canRefund && (
                      <button
                        onClick={() => setRefundFor(tr)}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded bg-[var(--accent-primary)] px-2.5 text-[11px] font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
                      >
                        <Banknote className="h-3 w-3" />
                        {t("refundButton")}
                      </button>
                    )}
                    <button
                      onClick={() => handleMarkPaid(tr)}
                      disabled={busyKey === key}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                    >
                      <Check className="h-3 w-3 text-[var(--positive)]" />
                      {t(needsApproval ? "requestMarkPaid" : "markPaid")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tabela bilansu uczestników */}
      <section className="overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border-default)] px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {t("memberBalancesTitle")}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11px] text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t("colPerson")}</th>
                <th className="px-4 py-2.5 text-right font-medium">
                  {t("colPaid")}
                </th>
                <th className="px-4 py-2.5 text-right font-medium">
                  {t("colOwed")}
                </th>
                <th className="px-4 py-2.5 text-right font-medium">
                  {t("colNet")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {balances.balances.map((b) => (
                <tr key={b.user.id}>
                  <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                    {b.user.name}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right text-[var(--text-secondary)]">
                    {formatMoney(b.paid_total, balances.currency)}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right text-[var(--text-secondary)]">
                    {formatMoney(b.owed_total, balances.currency)}
                  </td>
                  <td
                    className={`font-mono-num px-4 py-3 text-right font-semibold ${
                      b.net_balance > 0
                        ? "text-[var(--positive)]"
                        : b.net_balance < 0
                        ? "text-[var(--negative)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {formatMoney(b.net_balance, balances.currency, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Historia spłat */}
      {balances.settlements.length > 0 && (
        <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="border-b border-[var(--border-default)] px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("settlementsHistory")}
            </h2>
          </div>
          <div className="divide-y divide-[var(--border-default)]">
            {balances.settlements.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <span className="text-[var(--text-primary)]">
                    {s.from_user.name}
                  </span>
                  <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
                  <span className="text-[var(--text-primary)]">
                    {s.to_user.name}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num text-[var(--positive)]">
                    {formatMoney(s.amount, balances.currency)}
                  </span>
                  <button
                    onClick={() => handleUndoSettlement(s.id)}
                    disabled={busyKey === s.id}
                    title={t(needsApproval ? "requestUndoSettlement" : "undoSettlement")}
                    aria-label={t(needsApproval ? "requestUndoSettlement" : "undoSettlement")}
                    className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--negative)]"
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