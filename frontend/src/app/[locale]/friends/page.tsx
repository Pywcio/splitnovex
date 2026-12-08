"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Trash2, UserPlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { ApiError, apiFetch } from "@/lib/api";
import { FriendsOverview } from "@/lib/types";

export default function FriendsPage() {
  const t = useTranslations("friends");

  const [data, setData] = useState<FriendsOverview | null>(null);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadFriends = useCallback(async () => {
    const res = await apiFetch<FriendsOverview>("/friends");
    setData(res);
  }, []);

  useEffect(() => {
    loadFriends().catch(() => {});
  }, [loadFriends]);

  async function handleSendRequest(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    try {
      const res = await apiFetch<{ status: string }>("/friends/request", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setEmail("");
      setFeedback({
        type: "ok",
        text:
          res.status === "accepted"
            ? t("requestAutoAccepted")
            : t("requestSent"),
      });
      await loadFriends();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) setFeedback({ type: "err", text: t("userNotFound") });
        else if (err.status === 409) setFeedback({ type: "err", text: t("alreadyFriends") });
        else if (err.status === 400) setFeedback({ type: "err", text: t("cannotAddSelf") });
        else setFeedback({ type: "err", text: err.message });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAction(path: string, method: "POST" | "DELETE" = "POST") {
    await apiFetch(path, { method });
    await loadFriends();
  }

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
          {t("title")}
        </h1>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          {t("subtitle")}
        </p>
      </div>

      {/* Formularz dodawania po mailu */}
      <form
        onSubmit={handleSendRequest}
        className="mb-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
      >
        <label className="mb-2 block text-xs font-medium text-[var(--text-secondary)]">
          {t("addTitle")}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="email"
            required
            placeholder={t("emailPlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-10 flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-4 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{t("sendRequest")}</span>
          </button>
        </div>

        {feedback && (
          <p
            className={`mt-2.5 text-xs ${
              feedback.type === "ok"
                ? "text-[var(--positive)]"
                : "text-[var(--negative)]"
            }`}
          >
            {feedback.text}
          </p>
        )}
      </form>

      <div className="space-y-8">
        {/* Otrzymane zaproszenia */}
        {data && data.incoming_requests.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("incomingTitle")} ({data.incoming_requests.length})
            </h2>
            <div className="divide-y divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
              {data.incoming_requests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {req.user.name}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {req.user.email}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        handleAction(`/friends/requests/${req.id}/accept`)
                      }
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md bg-[var(--accent-primary)] px-3 text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t("accept")}
                    </button>
                    <button
                      onClick={() =>
                        handleAction(`/friends/requests/${req.id}/decline`)
                      }
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-[var(--border-default)] px-2.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                      {t("decline")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Lista zaakceptowanych znajomych */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {t("listTitle")} ({data?.friends.length ?? 0})
          </h2>

          {!data || data.friends.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--text-secondary)]">
              {t("emptyList")}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
              {data.friends.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {f.name}
                    </p>
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      {f.email}
                    </p>
                  </div>
                  <button
                    onClick={() => handleAction(`/friends/${f.id}`, "DELETE")}
                    title={t("remove")}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-[var(--border-default)] px-2.5 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--negative-border)] hover:text-[var(--negative)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t("remove")}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Wysłane zaproszenia */}
        {data && data.outgoing_requests.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("outgoingTitle")} ({data.outgoing_requests.length})
            </h2>
            <div className="divide-y divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
              {data.outgoing_requests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {req.user.name}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {req.user.email}
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      handleAction(`/friends/${req.user.id}`, "DELETE")
                    }
                    className="h-8 cursor-pointer rounded-md border border-[var(--border-default)] px-2.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {t("cancelRequest")}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}