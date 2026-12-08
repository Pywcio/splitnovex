"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ChevronDown, ChevronUp, Undo2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { RequestExpenseDiff } from "@/components/request-expense-diff";
import { ApiError, apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { GroupDetail, GroupRequestItem, RequestStatus } from "@/lib/types";

interface GroupRequestsPanelProps {
  group: GroupDetail;
  currentUserId: string;
  /** Odświeża dane grupy (wydatki, salda, liczniki) po zatwierdzeniu/odrzuceniu */
  onChanged: () => Promise<void>;
}

const STATUS_STYLE: Record<RequestStatus, string> = {
  PENDING: "border-[var(--border-strong)] text-[var(--text-primary)]",
  APPROVED: "border-[var(--positive-border)] text-[var(--positive)]",
  REJECTED: "border-[var(--negative-border)] text-[var(--negative)]",
  CANCELLED: "border-[var(--border-default)] text-[var(--text-muted)]",
};

export function GroupRequestsPanel({ group, currentUserId, onChanged }: GroupRequestsPanelProps) {
  const t = useTranslations("requests");
  const locale = useLocale();
  const isAdmin = group.my_role === "ADMIN";

  const [items, setItems] = useState<GroupRequestItem[] | null>(null);
  const [onlyPending, setOnlyPending] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Szczegóły rozpatrzonych próśb domyślnie zwinięte; oczekujące zawsze rozwinięte
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const data = await apiFetch<GroupRequestItem[]>(
      `/groups/${group.id}/requests${onlyPending ? "?only_pending=true" : ""}`
    );
    setItems(data);
  }, [group.id, onlyPending]);

  useEffect(() => {
    load().catch(() => setItems([]));
  }, [load]);

  const money = (v: number | undefined) =>
    v === undefined ? "?" : formatMoney(v, group.currency);

  /** Czytelny opis prośby na podstawie `details` z backendu */
  function describe(r: GroupRequestItem): string {
    const d = r.details;
    if (d.missing) return t("missing");
    switch (r.type) {
      case "EXPENSE_CREATE":
        return t("descExpenseCreate", {
          title: d.title ?? "",
          amount: money(d.amount),
          payer: d.paid_by_name ?? "?",
          count: d.participants ?? 0,
        });
      case "EXPENSE_UPDATE":
        return t("descExpenseUpdate", {
          oldTitle: d.old_title ?? "",
          oldAmount: money(d.old_amount),
          title: d.title ?? "",
          amount: money(d.amount),
        });
      case "EXPENSE_DELETE":
        return t("descExpenseDelete", { title: d.title ?? "", amount: money(d.amount) });
      case "SETTLEMENT_CREATE":
        return t("descSettlementCreate", {
          from: d.from_name ?? "?",
          to: d.to_name ?? "?",
          amount: money(d.amount),
        });
      case "SETTLEMENT_DELETE":
        return t("descSettlementDelete", {
          from: d.from_name ?? "?",
          to: d.to_name ?? "?",
          amount: money(d.amount),
        });
      case "MEMBER_ADD":
        return t("descMemberAdd", { name: d.name ?? "?", email: d.email ?? "" });
      case "MEMBER_INVITE":
        return t("descMemberInvite", { email: d.email ?? "?" });
    }
  }

  async function act(r: GroupRequestItem, action: "approve" | "reject" | "cancel") {
    setBusyId(r.id);
    setError(null);
    try {
      await apiFetch(`/groups/${group.id}/requests/${r.id}/${action}`, { method: "POST" });
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_NO_LONGER_VALID") {
        setError(t("errNoLongerValid"));
      } else if (err instanceof ApiError && err.code === "REQUEST_ALREADY_RESOLVED") {
        setError(t("errAlreadyResolved"));
        await load();
      } else {
        setError(t("errGeneric"));
      }
    } finally {
      setBusyId(null);
    }
  }

  const filterBtn = (active: boolean) =>
    `cursor-pointer rounded px-2 py-1 text-[11px] font-medium ${
      active
        ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
    }`;

  return (
    <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {isAdmin ? t("titleAdmin") : t("titleMember")}
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {isAdmin ? t("hintAdmin") : t("hintMember")}
          </p>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={() => setOnlyPending(true)} className={filterBtn(onlyPending)}>
            {t("filterPending")}
          </button>
          <button type="button" onClick={() => setOnlyPending(false)} className={filterBtn(!onlyPending)}>
            {t("filterAll")}
          </button>
        </div>
      </div>

      {error && (
        <p className="border-b border-[var(--border-default)] px-4 py-2.5 text-[11px] text-[var(--negative)]">
          {error}
        </p>
      )}

      {items === null ? (
        <div className="h-20 animate-pulse" />
      ) : items.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-[var(--text-secondary)]">{t("empty")}</p>
      ) : (
        <div className="divide-y divide-[var(--border-default)]">
          {items.map((r) => {
            const pending = r.status === "PENDING";
            const mine = r.requester.id === currentUserId;
            const isExpense = r.type.startsWith("EXPENSE_");
            const hasDiff = isExpense && !r.details.missing && Boolean(r.details.before || r.details.after);
            const open = pending || expanded.has(r.id);
            return (
              <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                      {t(`type.${r.type}`)}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_STYLE[r.status]}`}
                    >
                      {t(`status.${r.status}`)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-primary)]">{describe(r)}</p>
                  {hasDiff && !pending && (
                    <button
                      type="button"
                      onClick={() => toggle(r.id)}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      {open ? t("hideDetails") : t("showDetails")}
                    </button>
                  )}
                  {hasDiff && open && (
                    <RequestExpenseDiff
                      before={r.type === "EXPENSE_CREATE" ? null : r.details.before}
                      after={r.type === "EXPENSE_DELETE" ? null : r.details.after}
                      currency={group.currency}
                      requesterId={r.requester.id}
                      requesterName={r.requester.name}
                      changedSinceRequest={pending && r.details.changed_since_request}
                    />
                  )}
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {t("byLine", {
                      name: mine ? t("you") : r.requester.name,
                      date: new Date(r.created_at).toLocaleString(locale),
                    })}
                    {r.resolved_by && !pending && ` · ${t("resolvedBy", { name: r.resolved_by.name })}`}
                  </p>
                </div>

                {pending && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => act(r, "approve")}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded bg-[var(--accent-primary)] px-2.5 text-[11px] font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                          {t("approve")}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => act(r, "reject")}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[var(--border-default)] px-2.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--negative-border)] hover:text-[var(--negative)] disabled:opacity-50"
                        >
                          <X className="h-3 w-3" />
                          {t("reject")}
                        </button>
                      </>
                    )}
                    {mine && !isAdmin && (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => act(r, "cancel")}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[var(--border-default)] px-2.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                      >
                        <Undo2 className="h-3 w-3" />
                        {t("cancel")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
