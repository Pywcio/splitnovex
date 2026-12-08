"use client";

import { useState } from "react";
import { ArrowRight, Check, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { ApiError, apiFetch, isPendingApproval } from "@/lib/api";
import type { RequestNotice } from "@/components/request-notice";
import { formatMoney } from "@/lib/money";
import { GroupBalances, SuggestedTransfer } from "@/lib/types";

interface BalancesPanelProps {
  groupId: string;
  balances: GroupBalances;
  onUpdated: () => Promise<void>;
  onNotice?: (notice: RequestNotice) => void;
  /** Spłaty członka trafiają do admina jako prośby */
  needsApproval?: boolean;
}

export function BalancesPanel({
  groupId,
  balances,
  onUpdated,
  onNotice,
  needsApproval = false,
}: BalancesPanelProps) {
  const t = useTranslations("expenses");
  const [busyKey, setBusyKey] = useState<string | null>(null);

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

  return (
    <div className="space-y-6">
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
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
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

                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                      {formatMoney(tr.amount, balances.currency)}
                    </span>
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