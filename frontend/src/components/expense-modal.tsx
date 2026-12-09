"use client";

import { useMemo, useState } from "react";
import { Check, QrCode, SlidersHorizontal, Smartphone, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { ApiError, apiFetch, isPendingApproval } from "@/lib/api";
import type { RequestNotice } from "@/components/request-notice";
import {
  formatMoney,
  parseNonNegativeGrosze,
  parsePositiveGrosze,
  previewWeightedDistribution,
} from "@/lib/money";
import { formatAccount, formatPhone, normalizeAccount, normalizePhone } from "@/lib/refund";
import { ExpenseItem, GroupMember, SplitType } from "@/lib/types";

interface ExpenseModalProps {
  groupId: string;
  currency: string;
  members: GroupMember[];
  currentUserId: string;
  initialExpense?: ExpenseItem | null;
  openPeopleImmediately?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  /** Wywoływane, gdy zmiana trafiła do akceptacji admina (202) albo prośba już istnieje */
  onNotice?: (notice: RequestNotice) => void;
  /** Zwykły członek w grupie, gdzie zmiany zatwierdza admin: zapis = wysłanie prośby */
  needsApproval?: boolean;
  /** Dane do zwrotu z ostatniego własnego wydatku w grupie — podpowiedź przy nowym wydatku */
  lastRefund?: { account: string | null; blikPhone: string | null } | null;
}

export function ExpenseModal({
  groupId,
  currency,
  members,
  currentUserId,
  initialExpense,
  openPeopleImmediately = false,
  onClose,
  onSaved,
  onNotice,
  needsApproval = false,
  lastRefund = null,
}: ExpenseModalProps) {
  const t = useTranslations("expenses");
  const isEditing = Boolean(initialExpense);

  const [title, setTitle] = useState(initialExpense?.title ?? "");
  const [amountStr, setAmountStr] = useState(
    initialExpense
      ? (initialExpense.amount / 100).toFixed(2).replace(".", ",")
      : ""
  );
  const [paidById, setPaidById] = useState(
    initialExpense?.paid_by.id ?? currentUserId
  );
  // Zwrot pieniędzy: przy edycji dane z wydatku, przy nowym — z ostatniego własnego wydatku
  const refundSource = initialExpense
    ? { account: initialExpense.refund_account ?? null, blikPhone: initialExpense.refund_blik_phone ?? null }
    : lastRefund;
  const [refundQr, setRefundQr] = useState(Boolean(refundSource?.account));
  const [account, setAccount] = useState(refundSource?.account ? formatAccount(refundSource.account) : "");
  const [refundBlik, setRefundBlik] = useState(Boolean(refundSource?.blikPhone));
  const [phone, setPhone] = useState(refundSource?.blikPhone ? formatPhone(refundSource.blikPhone) : "");
  // Dane do zwrotu ustawia tylko płacący (backend tego pilnuje) i tylko w PLN (QR i BLIK są krajowe)
  const canSetRefund = paidById === currentUserId && currency === "PLN";

  const [splitType, setSplitType] = useState<SplitType>(
    initialExpense?.split_type ?? "EQUAL"
  );

  // Przy edycji lub wyborze wag/kwot/procentów od razu pokazujemy „Zarządzaj osobami”
  const [showManagePeople, setShowManagePeople] = useState(
    openPeopleImmediately ||
      Boolean(initialExpense) ||
      splitType !== "EQUAL"
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialExpense
      ? initialExpense.shares.map((s) => s.user.id)
      : members.map((m) => m.user.id)
  );

  const [weights, setWeights] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of members) map[m.user.id] = "1";
    if (initialExpense && initialExpense.split_type === "WEIGHT") {
      for (const s of initialExpense.shares) {
        map[s.user.id] = String(s.weight);
      }
    }
    return map;
  });

  const [percentages, setPercentages] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    const even = members.length > 0 ? (100 / members.length).toFixed(2) : "0";
    for (const m of members) map[m.user.id] = even;
    if (initialExpense && initialExpense.split_type === "PERCENTAGE") {
      for (const s of initialExpense.shares) {
        map[s.user.id] = String(s.weight);
      }
    }
    return map;
  });

  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of members) map[m.user.id] = "0,00";
    if (initialExpense) {
      for (const s of initialExpense.shares) {
        map[s.user.id] = (s.owed_amount / 100).toFixed(2).replace(".", ",");
      }
    }
    return map;
  });

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const totalGrosze = parsePositiveGrosze(amountStr) ?? 0;

  // Podgląd na żywo kto ile zapłaci przy aktualnych ustawieniach
  const livePreview = useMemo(() => {
    if (totalGrosze <= 0 || selectedIds.length === 0) return {};
    if (splitType === "EQUAL") {
      const w: Record<string, number> = {};
      for (const uid of selectedIds) w[uid] = 1;
      return previewWeightedDistribution(totalGrosze, w);
    }
    if (splitType === "WEIGHT") {
      const w: Record<string, number> = {};
      for (const uid of selectedIds) {
        const parsed = Number((weights[uid] ?? "0").replace(",", "."));
        if (parsed > 0) w[uid] = parsed;
      }
      return previewWeightedDistribution(totalGrosze, w);
    }
    if (splitType === "PERCENTAGE") {
      const w: Record<string, number> = {};
      for (const uid of selectedIds) {
        const parsed = Number((percentages[uid] ?? "0").replace(",", "."));
        if (parsed > 0) w[uid] = parsed;
      }
      return previewWeightedDistribution(totalGrosze, w);
    }
    const out: Record<string, number> = {};
    for (const uid of selectedIds) {
      out[uid] = parseNonNegativeGrosze(exactAmounts[uid] ?? "0") ?? 0;
    }
    return out;
  }, [totalGrosze, selectedIds, splitType, weights, percentages, exactAmounts]);

  function toggleMember(uid: string) {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  function handleSplitTypeChange(next: SplitType) {
    setSplitType(next);
    if (next !== "EQUAL") {
      setShowManagePeople(true);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedTotal = parsePositiveGrosze(amountStr);
    if (!parsedTotal) {
      setError(t("errAmount"));
      return;
    }
    if (selectedIds.length === 0) {
      setError(t("errNoPeople"));
      return;
    }

    const sharesPayload = [];

    if (splitType === "EQUAL") {
      for (const uid of selectedIds) {
        sharesPayload.push({ user_id: uid, weight: 1 });
      }
    } else if (splitType === "WEIGHT") {
      for (const uid of selectedIds) {
        const w = Number((weights[uid] ?? "0").replace(",", "."));
        if (!Number.isFinite(w) || w <= 0) {
          setError(t("errWeightInvalid"));
          return;
        }
        sharesPayload.push({ user_id: uid, weight: w });
      }
    } else if (splitType === "PERCENTAGE") {
      let pctSum = 0;
      for (const uid of selectedIds) {
        const p = Number((percentages[uid] ?? "0").replace(",", "."));
        if (!Number.isFinite(p) || p < 0) {
          setError(t("errPctMismatch", { current: "0" }));
          return;
        }
        pctSum += p;
        sharesPayload.push({ user_id: uid, percentage: p, weight: 1 });
      }
      if (Math.abs(pctSum - 100) > 0.01) {
        setError(t("errPctMismatch", { current: pctSum.toFixed(2) }));
        return;
      }
    } else if (splitType === "EXACT") {
      let exactSum = 0;
      for (const uid of selectedIds) {
        const g = parseNonNegativeGrosze(exactAmounts[uid] ?? "");
        if (g === null) {
          setError(t("errAmount"));
          return;
        }
        exactSum += g;
        sharesPayload.push({ user_id: uid, exact_amount: g, weight: 1 });
      }
      if (exactSum !== parsedTotal) {
        setError(
          t("errExactMismatch", {
            current: formatMoney(exactSum, currency),
            total: formatMoney(parsedTotal, currency),
          })
        );
        return;
      }
    }

    let refund: { account: string | null; blik_phone: string | null } | null | undefined = undefined;
    if (canSetRefund) {
      const acc = refundQr ? normalizeAccount(account) : null;
      const tel = refundBlik ? normalizePhone(phone) : null;
      if (refundQr && !acc) {
        setError(t("errAccount"));
        return;
      }
      if (refundBlik && !tel) {
        setError(t("errPhone"));
        return;
      }
      refund = acc || tel ? { account: acc, blik_phone: tel } : null;
    }

    setSubmitting(true);
    try {
      const endpoint = isEditing
        ? `/groups/${groupId}/expenses/${initialExpense!.id}`
        : `/groups/${groupId}/expenses`;

      const res = await apiFetch<unknown>(endpoint, {
        method: isEditing ? "PUT" : "POST",
        body: JSON.stringify({
          title,
          amount: parsedTotal,
          split_type: splitType,
          paid_by_id: paidById,
          shares: sharesPayload,
          // undefined = pole pominięte (edytuje ktoś inny niż płacący — backend zostawia dane)
          ...(refund !== undefined && { refund }),
        }),
      });
      await onSaved();
      if (isPendingApproval(res)) onNotice?.("pending");
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_EXISTS") {
        onNotice?.("exists");
        onClose();
      } else if (err instanceof ApiError) setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const splitOptions: { value: SplitType; label: string }[] = [
    { value: "EQUAL", label: t("splitEqual") },
    { value: "WEIGHT", label: t("splitWeight") },
    { value: "EXACT", label: t("splitExact") },
    { value: "PERCENTAGE", label: t("splitPercentage") },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--overlay)] p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-xl border border-[var(--border-default)] bg-[var(--bg-surface)] sm:rounded-lg">
        {/* Nagłówek modala */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {needsApproval
              ? t(isEditing ? "requestEditTitle" : "requestNewTitle")
              : isEditing
                ? t("editExpense")
                : t("newExpenseTitle")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          {error && (
            <div className="rounded-md border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2.5 text-xs text-[var(--negative-text)]">
              {error}
            </div>
          )}

          {/* Nazwa i kwota */}
          <div className="grid gap-4 sm:grid-cols-5">
            <div className="space-y-1.5 sm:col-span-3">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("titleLabel")}
              </label>
              <input
                type="text"
                required
                placeholder={t("titlePlaceholder")}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("amountLabel")} ({currency})
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="0,00"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="font-mono-num h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-right text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>

          {/* Kto zapłacił */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {t("paidByLabel")}
            </label>
            <select
              value={paidById}
              onChange={(e) => setPaidById(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
            >
              {members.map((m) => (
                <option key={m.user.id} value={m.user.id}>
                  {m.user.name} ({m.user.email})
                </option>
              ))}
            </select>
          </div>

          {/* Zwrot pieniędzy — tylko gdy płacę ja (i grupa jest w PLN) */}
          {canSetRefund && (
            <div className="space-y-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">{t("refundTitle")}</p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{t("refundHint")}</p>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={refundQr}
                  onChange={(e) => setRefundQr(e.target.checked)}
                  className="h-4 w-4 cursor-pointer accent-[var(--accent-primary)]"
                />
                <QrCode className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                {t("refundQr")}
              </label>
              {refundQr && (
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
                  className="font-mono-num h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              )}

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={refundBlik}
                  onChange={(e) => setRefundBlik(e.target.checked)}
                  className="h-4 w-4 cursor-pointer accent-[var(--accent-primary)]"
                />
                <Smartphone className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                {t("refundBlik")}
              </label>
              {refundBlik && (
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
                  className="font-mono-num h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              )}

              {(refundQr || refundBlik) && (
                <p className="text-[11px] text-[var(--text-muted)]">{t("refundPrivacy")}</p>
              )}
            </div>
          )}

          {/* Wybór sposobu podziału z listy */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {t("splitTypeLabel")}
            </label>
            <div className="grid grid-cols-4 gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1">
              {splitOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSplitTypeChange(opt.value)}
                  className={`h-8 cursor-pointer rounded text-xs font-medium transition-colors ${
                    splitType === opt.value
                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Przycisk „Zarządzaj osobami” + lista uczestników i wag */}
          <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)]">
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setShowManagePeople((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>{t("managePeople")}</span>
                <span className="font-mono-num rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                  {t("selectedCount", {
                    selected: selectedIds.length,
                    total: members.length,
                  })}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedIds(members.map((m) => m.user.id))}
                className="cursor-pointer text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t("selectAll")}
              </button>
            </div>

            {showManagePeople && (
              <div className="divide-y divide-[var(--border-default)] border-t border-[var(--border-default)]">
                {members.map((m) => {
                  const uid = m.user.id;
                  const checked = selectedIds.includes(uid);
                  const previewVal = livePreview[uid] ?? 0;

                  return (
                    <div
                      key={uid}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMember(uid)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                              : "border-[var(--border-strong)]"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        <span
                          className={`truncate text-xs ${
                            checked
                              ? "font-medium text-[var(--text-primary)]"
                              : "text-[var(--text-muted)] line-through"
                          }`}
                        >
                          {m.user.name}
                        </span>
                      </button>

                      {checked && (
                        <div className="flex items-center gap-2.5">
                          {splitType === "WEIGHT" && (
                            <div className="flex items-center gap-1">
                              <span className="text-[11px] text-[var(--text-muted)]">
                                {t("weightLabel")}:
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={weights[uid] ?? "1"}
                                onChange={(e) =>
                                  setWeights((prev) => ({
                                    ...prev,
                                    [uid]: e.target.value,
                                  }))
                                }
                                className="font-mono-num h-7 w-14 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 text-right text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                              />
                            </div>
                          )}

                          {splitType === "PERCENTAGE" && (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={percentages[uid] ?? "0"}
                                onChange={(e) =>
                                  setPercentages((prev) => ({
                                    ...prev,
                                    [uid]: e.target.value,
                                  }))
                                }
                                className="font-mono-num h-7 w-16 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 text-right text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                              />
                              <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                                %
                              </span>
                            </div>
                          )}

                          {splitType === "EXACT" && (
                            <input
                              type="text"
                              inputMode="decimal"
                              value={exactAmounts[uid] ?? "0,00"}
                              onChange={(e) =>
                                setExactAmounts((prev) => ({
                                  ...prev,
                                  [uid]: e.target.value,
                                }))
                              }
                              className="font-mono-num h-7 w-24 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 text-right text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                            />
                          )}

                          {splitType !== "EXACT" && (
                            <span className="font-mono-num w-24 text-right text-xs text-[var(--text-secondary)]">
                              {formatMoney(previewVal, currency)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Przyciski zapisu */}
          {needsApproval && (
            <p className="rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
              {t("requestModalHint")}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-[var(--border-default)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-9 cursor-pointer rounded-md border border-[var(--border-default)] px-4 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {t("cancel")}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 cursor-pointer rounded-md bg-[var(--accent-primary)] px-4 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50"
            >
              {needsApproval ? t("sendRequest") : t("saveExpense")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}