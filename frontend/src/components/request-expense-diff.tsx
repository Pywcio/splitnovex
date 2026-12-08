"use client";

import { AlertTriangle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatMoney } from "@/lib/money";
import { ExpenseSnapshot, SplitType } from "@/lib/types";

interface RequestExpenseDiffProps {
  /** Stan przed zmianą (brak = nowy wydatek) */
  before?: ExpenseSnapshot | null;
  /** Stan po zmianie (brak = usunięcie wydatku) */
  after?: ExpenseSnapshot | null;
  currency: string;
  requesterId: string;
  requesterName: string;
  changedSinceRequest?: boolean;
}

interface PersonRow {
  id: string;
  name: string;
  before: { owed: number | null; weight: number } | null;
  after: { owed: number | null; weight: number } | null;
  /** Zmiana salda netto tej osoby przez ten wydatek (zapłacone − należne) */
  delta: number;
}

/** Saldo netto osoby w ramach jednego wydatku: ile zapłaciła minus ile jest winna. */
function netOf(snap: ExpenseSnapshot | null | undefined, userId: string): number {
  if (!snap) return 0;
  const paid = snap.paid_by_id === userId ? snap.amount : 0;
  const owed = snap.shares.find((s) => s.user_id === userId)?.owed_amount ?? 0;
  return paid - owed;
}

function buildPeople(before?: ExpenseSnapshot | null, after?: ExpenseSnapshot | null): PersonRow[] {
  const names = new Map<string, string>();
  for (const snap of [before, after]) {
    if (!snap) continue;
    names.set(snap.paid_by_id, snap.paid_by_name ?? "?");
    for (const s of snap.shares) names.set(s.user_id, s.name ?? "?");
  }
  const share = (snap: ExpenseSnapshot | null | undefined, id: string) => {
    const s = snap?.shares.find((x) => x.user_id === id);
    return s ? { owed: s.owed_amount, weight: s.weight } : null;
  };
  return [...names.entries()]
    .map(([id, name]) => ({
      id,
      name,
      before: share(before, id),
      after: share(after, id),
      delta: netOf(after, id) - netOf(before, id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Porównanie wydatku „przed → po” dla prośby: pola wydatku i udział każdej osoby.
 * Kolumna „wpływ na saldo” pokazuje, kto realnie zyskuje, a kto traci na zmianie —
 * to pozwala adminowi wyłapać prośby, które ktoś wysyła na własną korzyść.
 */
export function RequestExpenseDiff({
  before,
  after,
  currency,
  requesterId,
  requesterName,
  changedSinceRequest,
}: RequestExpenseDiffProps) {
  const t = useTranslations("requests.diff");
  const tExp = useTranslations("expenses");
  const locale = useLocale();

  const isUpdate = Boolean(before && after);
  const money = (v: number | null | undefined) => (v == null ? "—" : formatMoney(v, currency));
  const splitLabel = (v: SplitType) =>
    ({
      EQUAL: tExp("splitEqual"),
      WEIGHT: tExp("splitWeight"),
      EXACT: tExp("splitExact"),
      PERCENTAGE: tExp("splitPercentage"),
    })[v] ?? v;
  const date = (v: string | null) => (v ? new Date(v).toLocaleDateString(locale) : "—");

  const fields: { label: string; before: string | null; after: string | null }[] = [
    { label: t("fTitle"), before: before ? before.title : null, after: after ? after.title : null },
    { label: t("fAmount"), before: before ? money(before.amount) : null, after: after ? money(after.amount) : null },
    {
      label: t("fPaidBy"),
      before: before ? (before.paid_by_name ?? "?") : null,
      after: after ? (after.paid_by_name ?? "?") : null,
    },
    {
      label: t("fSplit"),
      before: before ? splitLabel(before.split_type) : null,
      after: after ? splitLabel(after.split_type) : null,
    },
    {
      label: t("fDate"),
      before: before ? date(before.expense_date) : null,
      after: after ? date(after.expense_date) : null,
    },
  ];

  const people = buildPeople(before, after);
  const showWeights = before?.split_type === "WEIGHT" || after?.split_type === "WEIGHT";
  const shareText = (s: { owed: number | null; weight: number } | null) =>
    s === null
      ? "—"
      : `${money(s.owed)}${showWeights ? ` · ${t("weightShort", { value: s.weight })}` : ""}`;
  const personChanged = (p: PersonRow) =>
    p.before?.owed !== p.after?.owed || p.before?.weight !== p.after?.weight;

  const changedFields = isUpdate ? fields.filter((f) => f.before !== f.after).length : 0;
  const changedPeople = isUpdate ? people.filter(personChanged).length : 0;
  const requesterDelta = people.find((p) => p.id === requesterId)?.delta ?? 0;

  const rowCls = (changed: boolean) =>
    changed ? "bg-[var(--warning-bg)]" : "text-[var(--text-muted)]";

  return (
    <div className="mt-2 space-y-2.5">
      {/* Ostrzeżenia na górze, żeby admin nie mógł ich przeoczyć */}
      {changedSinceRequest && (
        <Warning>{t("warnChanged")}</Warning>
      )}
      {after?.valid === false && <Warning>{t("warnInvalid")}</Warning>}
      {requesterDelta > 0 && (
        <Warning>
          {t(before ? "warnRequesterGain" : "warnRequesterGainCreate", {
            name: requesterName,
            amount: money(requesterDelta),
          })}
        </Warning>
      )}

      {isUpdate && (
        <p className="text-[11px] text-[var(--text-secondary)]">
          {changedFields + changedPeople === 0
            ? t("noChanges")
            : t("summary", { fields: changedFields, people: changedPeople })}
        </p>
      )}

      {/* Pola wydatku */}
      <div className="overflow-x-auto rounded border border-[var(--border-default)]">
        <table className="w-full text-[11px]">
          <thead className="bg-[var(--bg-subtle)] text-left text-[var(--text-muted)]">
            <tr>
              <th className="px-2.5 py-1.5 font-medium">{t("colField")}</th>
              {before && <th className="px-2.5 py-1.5 font-medium">{t("colBefore")}</th>}
              {after && <th className="px-2.5 py-1.5 font-medium">{t("colAfter")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-default)]">
            {fields.map((f) => {
              const changed = isUpdate && f.before !== f.after;
              return (
                <tr key={f.label} className={isUpdate ? rowCls(changed) : ""}>
                  <td className="px-2.5 py-1.5 text-[var(--text-secondary)]">{f.label}</td>
                  {before && (
                    <td className={`px-2.5 py-1.5 ${changed ? "text-[var(--text-secondary)] line-through" : ""}`}>
                      {f.before}
                    </td>
                  )}
                  {after && (
                    <td className={`px-2.5 py-1.5 ${changed ? "font-semibold text-[var(--text-primary)]" : ""}`}>
                      {f.after}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Osoby: udział i realny wpływ na saldo */}
      <div className="overflow-x-auto rounded border border-[var(--border-default)]">
        <table className="w-full text-[11px]">
          <thead className="bg-[var(--bg-subtle)] text-left text-[var(--text-muted)]">
            <tr>
              <th className="px-2.5 py-1.5 font-medium">{t("colPerson")}</th>
              {before && <th className="px-2.5 py-1.5 font-medium">{isUpdate ? t("colShareBefore") : t("colShare")}</th>}
              {after && <th className="px-2.5 py-1.5 font-medium">{isUpdate ? t("colShareAfter") : t("colShare")}</th>}
              <th className="px-2.5 py-1.5 text-right font-medium">{t("colImpact")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-default)]">
            {people.map((p) => {
              const changed = isUpdate && personChanged(p);
              return (
                <tr key={p.id} className={isUpdate ? rowCls(changed) : ""}>
                  <td className="px-2.5 py-1.5 text-[var(--text-primary)]">
                    <span>{p.name}</span>
                    {p.id === requesterId && (
                      <span className="ml-1.5 rounded border border-[var(--border-strong)] px-1 text-[9px] uppercase text-[var(--text-secondary)]">
                        {t("requesterBadge")}
                      </span>
                    )}
                    {isUpdate && !p.before && p.after && (
                      <span className="ml-1.5 text-[10px] text-[var(--positive)]">{t("added")}</span>
                    )}
                    {isUpdate && p.before && !p.after && (
                      <span className="ml-1.5 text-[10px] text-[var(--negative)]">{t("removed")}</span>
                    )}
                  </td>
                  {before && (
                    <td className={`px-2.5 py-1.5 font-mono-num ${changed ? "text-[var(--text-secondary)] line-through" : ""}`}>
                      {shareText(p.before)}
                    </td>
                  )}
                  {after && (
                    <td className={`px-2.5 py-1.5 font-mono-num ${changed ? "font-semibold text-[var(--text-primary)]" : ""}`}>
                      {shareText(p.after)}
                    </td>
                  )}
                  <td
                    className={`px-2.5 py-1.5 text-right font-mono-num ${
                      p.delta > 0
                        ? "text-[var(--positive)]"
                        : p.delta < 0
                          ? "text-[var(--negative)]"
                          : "text-[var(--text-muted)]"
                    }`}
                  >
                    {p.delta === 0 ? "0" : formatMoney(p.delta, currency, true)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-[var(--text-muted)]">{t("impactHint")}</p>
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 rounded border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)]">
      <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
      <span>{children}</span>
    </p>
  );
}
