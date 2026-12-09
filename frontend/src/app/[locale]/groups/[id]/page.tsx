"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Inbox,
  Mail,
  Plus,
  Settings,
  SlidersHorizontal,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { BalancesPanel } from "@/components/balances-panel";
import { ExpenseModal } from "@/components/expense-modal";
import { GroupRequestsPanel } from "@/components/group-requests-panel";
import { GroupSettingsPanel } from "@/components/group-settings-panel";
import { RequestNotice, RequestNoticeBanner } from "@/components/request-notice";
import { useAuth } from "@/context/auth-context";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, apiFetch, isPendingApproval } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import {
  ExpenseItem,
  FriendsOverview,
  FriendUser,
  GroupBalances,
  GroupDetail,
  GroupMember,
  SplitType,
} from "@/lib/types";

export default function GroupDetailPage() {
  const params = useParams<{ id: string }>();
  const groupId = params.id;
  const t = useTranslations("groups");
  const tExp = useTranslations("expenses");
  const { user } = useAuth();
  const router = useRouter();

  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [balances, setBalances] = useState<GroupBalances | null>(null);
  const [friends, setFriends] = useState<FriendUser[]>([]);

  const [activeTab, setActiveTab] = useState<
    "expenses" | "balances" | "requests" | "settings"
  >("expenses");
  const [notice, setNotice] = useState<RequestNotice | null>(null);

  // Link z maila do admina prowadzi na ?tab=requests
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "requests") setActiveTab("requests");
    // Link z maila „chce oddać Ci pieniądze” prowadzi na ?tab=balances
    else if (tab === "balances") setActiveTab("balances");
  }, []);
  const [expandedExpenseId, setExpandedExpenseId] = useState<string | null>(null);

  // Modal wydatku
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [openPeopleInModal, setOpenPeopleInModal] = useState(false);

  // Dodawanie znajomych / zaproszenia
  const [selectedFriendId, setSelectedFriendId] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMsg, setInviteMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [gData, eData, bData, fData] = await Promise.all([
      apiFetch<GroupDetail>(`/groups/${groupId}`),
      apiFetch<ExpenseItem[]>(`/groups/${groupId}/expenses`),
      apiFetch<GroupBalances>(`/groups/${groupId}/balances`),
      apiFetch<FriendsOverview>("/friends"),
    ]);
    setGroup(gData);
    setExpenses(eData);
    setBalances(bData);
    setFriends(fData.friends);
  }, [groupId]);

  useEffect(() => {
    loadData().catch(() => router.replace("/"));
  }, [loadData, router]);

  async function handleAddFriend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFriendId) return;
    setInviteMsg(null);
    try {
      const res = await apiFetch<unknown>(`/groups/${groupId}/members`, {
        method: "POST",
        body: JSON.stringify({ user_id: selectedFriendId }),
      });
      setSelectedFriendId("");
      if (isPendingApproval(res)) setInviteMsg({ type: "ok", text: t("requestSentToAdmin") });
      await loadData();
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_EXISTS") {
        setInviteMsg({ type: "err", text: t("requestAlreadyPending") });
      } else throw err;
    }
  }

  async function handleInviteEmail(e: React.FormEvent) {
    e.preventDefault();
    setInviteMsg(null);
    try {
      const res = await apiFetch<unknown>(`/groups/${groupId}/invite`, {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail }),
      });
      setInviteEmail("");
      setInviteMsg({
        type: "ok",
        text: isPendingApproval(res) ? t("requestSentToAdmin") : t("inviteCreated"),
      });
      await loadData();
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_EXISTS") {
        setInviteMsg({ type: "err", text: t("requestAlreadyPending") });
      } else if (err instanceof ApiError && err.status === 409) {
        const isMember = err.message.toLowerCase().includes("member");
        setInviteMsg({
          type: "err",
          text: isMember ? t("alreadyMember") : t("inviteAlreadySent"),
        });
      }
    }
  }

  async function handleDeleteExpense(expenseId: string) {
    if (!window.confirm(tExp(expenseNeedsApproval ? "requestDeleteConfirm" : "deleteConfirm"))) return;
    try {
      const res = await apiFetch<unknown>(`/groups/${groupId}/expenses/${expenseId}`, {
        method: "DELETE",
      });
      if (isPendingApproval(res)) setNotice("pending");
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_EXISTS") setNotice("exists");
      else throw err;
    }
    await loadData();
  }

  function copyLink(id: string, url: string) {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  function splitLabel(type: SplitType) {
    if (type === "WEIGHT") return tExp("splitWeight");
    if (type === "EXACT") return tExp("splitExact");
    if (type === "PERCENTAGE") return tExp("splitPercentage");
    return tExp("splitEqual");
  }

  if (!group || !balances || !user) {
    return (
      <AppShell>
        <div className="h-32 animate-pulse rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
      </AppShell>
    );
  }

  const memberIds = new Set(group.members.map((m) => m.user.id));
  const availableFriends = friends.filter((f) => !memberIds.has(f.id));
  const isAdmin = group.my_role === "ADMIN";
  // Uprawnienia z ustawień grupy (backend i tak je wymusza, tu tylko ukrywamy przyciski)
  // Zwykły członek w grupie z włączoną flagą wysyła prośby zamiast wykonywać akcje od razu
  const inviteNeedsApproval = !isAdmin && group.only_admin_can_invite;
  const expenseNeedsApproval = !isAdmin && group.only_admin_can_edit_expenses;
  // Ostatnie dane do zwrotu, które podałem przy własnym wydatku (lista jest od najnowszych)
  const myLastRefundExpense = expenses.find(
    (e) => e.paid_by.id === user.id && (e.refund_account || e.refund_blik_phone)
  );
  const lastRefund = myLastRefundExpense
    ? {
        account: myLastRefundExpense.refund_account ?? null,
        blikPhone: myLastRefundExpense.refund_blik_phone ?? null,
      }
    : null;

  // Przy edycji starego wydatku pokazujemy też osoby, które już opuściły grupę,
  // inaczej modal po cichu usunąłby je z podziału.
  const modalMembers: GroupMember[] = [...group.members];
  if (editingExpense) {
    const former = [editingExpense.paid_by, ...editingExpense.shares.map((s) => s.user)];
    for (const u of former) {
      if (!modalMembers.some((m) => m.user.id === u.id)) {
        modalMembers.push({ user: u, role: "MEMBER", joined_at: "" });
      }
    }
  }
  const myBalance =
    balances.balances.find((b) => b.user.id === user.id)?.net_balance ?? 0;

  return (
    <AppShell>
      {/* Nagłówek grupy */}
      <div className="mb-6">
        <Link
          href="/"
          className="mb-4 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("backToGroups")}
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                {group.name}
              </h1>
              <span className="font-mono-num rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
                {group.currency}
              </span>
            </div>
            {group.description && (
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {group.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setEditingExpense(null);
                setOpenPeopleInModal(false);
                setModalOpen(true);
              }}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              {tExp(expenseNeedsApproval ? "requestExpense" : "addExpense")}
            </button>
          </div>
        </div>

        {/* Pasek podsumowania finansowego grupy */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:max-w-md">
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
            <p className="text-[11px] text-[var(--text-muted)]">
              {tExp("totalSpent")}
            </p>
            <p className="font-mono-num mt-1 text-base font-semibold text-[var(--text-primary)]">
              {formatMoney(balances.total_expenses, group.currency)}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
            <p className="text-[11px] text-[var(--text-muted)]">
              {tExp("yourBalance")}
            </p>
            <p
              className={`font-mono-num mt-1 text-base font-semibold ${
                myBalance > 0
                  ? "text-[var(--positive)]"
                  : myBalance < 0
                  ? "text-[var(--negative)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              {formatMoney(myBalance, group.currency, true)}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Lewa / główna kolumna: Zakładki Wydatki & Rozliczenia */}
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {expenseNeedsApproval && (
            <p className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
              {tExp("approvalModeHint")}
            </p>
          )}
          {notice && (
            <RequestNoticeBanner
              notice={notice}
              onShowRequests={() => {
                setActiveTab("requests");
                setNotice(null);
              }}
              onClose={() => setNotice(null)}
            />
          )}
          <div className="flex gap-1 overflow-x-auto border-b border-[var(--border-default)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              onClick={() => setActiveTab("expenses")}
              className={`shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                activeTab === "expenses"
                  ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tExp("tabExpenses")} ({expenses.length})
            </button>
            <button
              onClick={() => setActiveTab("balances")}
              className={`shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                activeTab === "balances"
                  ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tExp("tabBalances")}
              {balances.transfers.length > 0 && (
                <span className="font-mono-num ml-1.5 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-primary)]">
                  {balances.transfers.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("requests")}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                activeTab === "requests"
                  ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              {t("tabRequests")}
              {group.pending_requests_count > 0 && (
                <span className="font-mono-num rounded bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-primary-fg)]">
                  {group.pending_requests_count}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("settings")}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                activeTab === "settings"
                  ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              {t("tabSettings")}
            </button>
          </div>

          {activeTab === "expenses" ? (
            expenses.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {tExp("emptyTitle")}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {tExp("emptyDesc")}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                {expenses.map((exp) => {
                  const isExpanded = expandedExpenseId === exp.id;
                  return (
                    <div key={exp.id}>
                      <div
                        onClick={() =>
                          setExpandedExpenseId(isExpanded ? null : exp.id)
                        }
                        className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg-subtle)]/50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                              {exp.title}
                            </p>
                            <span className="shrink-0 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                              {splitLabel(exp.split_type)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                            {tExp("paidByShort", { name: exp.paid_by.name })} ·{" "}
                            <span className="font-mono-num">
                              {tExp("peopleCount", { count: exp.shares.length })}
                            </span>
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                            {formatMoney(exp.amount, group.currency)}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3">
                          <div className="space-y-1.5">
                            {exp.shares.map((s) => (
                              <div
                                key={s.user.id}
                                className="flex items-center justify-between text-xs"
                              >
                                <span className="text-[var(--text-secondary)]">
                                  {s.user.name}
                                </span>
                                <div className="flex items-center gap-4">
                                  {exp.split_type === "WEIGHT" && (
                                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                                      {tExp("weightLabel")} {s.weight}
                                    </span>
                                  )}
                                  {exp.split_type === "PERCENTAGE" && (
                                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                                      {s.weight}%
                                    </span>
                                  )}
                                  <span className="font-mono-num w-24 text-right text-[var(--text-primary)]">
                                    {formatMoney(s.owed_amount, group.currency)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-[var(--border-default)] pt-3">
                            <button
                              onClick={() => {
                                setEditingExpense(exp);
                                setOpenPeopleInModal(true);
                                setModalOpen(true);
                              }}
                              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              {tExp(expenseNeedsApproval ? "requestManagePeople" : "managePeople")}
                            </button>
                            <button
                              onClick={() => handleDeleteExpense(exp.id)}
                              title={tExp(expenseNeedsApproval ? "requestDelete" : "deleteExpense")}
                              aria-label={tExp(expenseNeedsApproval ? "requestDelete" : "deleteExpense")}
                              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[var(--border-default)] px-2 text-[11px] text-[var(--text-muted)] hover:border-[var(--negative-border)] hover:text-[var(--negative)]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : activeTab === "balances" ? (
            <BalancesPanel
              groupId={groupId}
              balances={balances}
              onUpdated={loadData}
              onNotice={setNotice}
              needsApproval={expenseNeedsApproval}
              expenses={expenses}
              currentUserId={user.id}
              groupName={group.name}
            />
          ) : activeTab === "requests" ? (
            <GroupRequestsPanel
              group={group}
              currentUserId={user.id}
              onChanged={loadData}
            />
          ) : (
            <GroupSettingsPanel
              group={group}
              balances={balances}
              currentUserId={user.id}
              onUpdated={loadData}
            />
          )}
        </div>

        {/* Prawa kolumna: Uczestnicy i Zaproszenia */}
        <div className="min-w-0 space-y-6">
          <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("membersSection")} ({group.members.length})
            </h2>

            <div className="divide-y divide-[var(--border-default)]">
              {group.members.map((m) => (
                <div
                  key={m.user.id}
                  className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {m.user.name}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {m.user.email}
                    </p>
                  </div>
                  {m.role === "ADMIN" && (
                    <span className="font-mono-num rounded border border-[var(--border-default)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                      {t("roleAdmin")}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {inviteNeedsApproval && (
              <p className="mt-4 border-t border-[var(--border-default)] pt-4 text-[11px] text-[var(--text-muted)]">
                {t("inviteNeedsApproval")}
              </p>
            )}

            {availableFriends.length > 0 && (
              <form
                onSubmit={handleAddFriend}
                className="mt-4 space-y-2 border-t border-[var(--border-default)] pt-4"
              >
                <select
                  value={selectedFriendId}
                  onChange={(e) => setSelectedFriendId(e.target.value)}
                  className="h-9 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                >
                  <option value="">{t("addFriendPlaceholder")}</option>
                  {availableFriends.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.email})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!selectedFriendId}
                  className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {t(inviteNeedsApproval ? "requestAddFriendBtn" : "addFriendBtn")}
                </button>
              </form>
            )}

            <form
              onSubmit={handleInviteEmail}
              className="mt-4 space-y-2 border-t border-[var(--border-default)] pt-4"
            >
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                {t("inviteByEmailTitle")}
              </label>
              <input
                type="email"
                required
                placeholder={t("inviteEmailPlaceholder")}
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="h-9 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--accent-primary)] text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90"
              >
                <Mail className="h-3.5 w-3.5" />
                {t(inviteNeedsApproval ? "requestInviteBtn" : "inviteSendBtn")}
              </button>
              {inviteMsg && (
                <p
                  className={`text-[11px] ${
                    inviteMsg.type === "ok"
                      ? "text-[var(--positive)]"
                      : "text-[var(--negative)]"
                  }`}
                >
                  {inviteMsg.text}
                </p>
              )}
            </form>
          </section>

          {group.pending_invitations.length > 0 && (
            <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {t("pendingInvites")} ({group.pending_invitations.length})
              </h2>
              <div className="space-y-2.5">
                {group.pending_invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
                  >
                    <span className="truncate text-xs text-[var(--text-secondary)]">
                      {inv.email}
                    </span>
                    <button
                      onClick={() => copyLink(inv.id, inv.invite_url)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-80"
                    >
                      {copiedId === inv.id ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--positive)]" />
                          {t("copied")}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          {t("copyLink")}
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Modal dodawania / edycji wydatku */}
      {modalOpen && (
        <ExpenseModal
          groupId={groupId}
          currency={group.currency}
          members={modalMembers}
          currentUserId={user.id}
          initialExpense={editingExpense}
          openPeopleImmediately={openPeopleInModal}
          onClose={() => setModalOpen(false)}
          onSaved={loadData}
          onNotice={setNotice}
          needsApproval={expenseNeedsApproval}
          lastRefund={lastRefund}
        />
      )}
    </AppShell>
  );
}