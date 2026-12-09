"use client";

import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { AdminGroupView, AdminUserListView, AdminUserView } from "@/components/admin-views";
import { AppShell } from "@/components/app-shell";
import { apiFetch } from "@/lib/api";

type View = { kind: "list" } | { kind: "user"; id: string } | { kind: "group"; id: string };

/**
 * Panel głównego admina. Dostępny tylko przez subdomenę admina (mTLS w Caddy);
 * dodatkowo backend sprawdza sekret bramki i listę SUPERADMIN_EMAILS.
 */
export default function AdminPage() {
  const t = useTranslations("admin");
  const [access, setAccess] = useState<"checking" | "ok" | "denied">("checking");
  // Stos widoków: lista -> profil -> grupa -> profil członka ... „Wstecz” zdejmuje ostatni
  const [stack, setStack] = useState<View[]>([{ kind: "list" }]);
  const view = stack[stack.length - 1];

  useEffect(() => {
    apiFetch("/admin/me")
      .then(() => setAccess("ok"))
      .catch(() => setAccess("denied"));
  }, []);

  const push = (v: View) => {
    setStack((s) => [...s, v]);
    window.scrollTo({ top: 0 });
  };
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">{t("title")}</h1>
        <p className="text-xs text-[var(--text-secondary)]">{t("subtitle")}</p>
      </div>

      {access === "checking" && <div className="h-24 animate-pulse rounded-lg bg-[var(--bg-surface)]" />}

      {access === "denied" && (
        <div className="flex items-start gap-3 rounded-lg border border-[var(--negative-border)] bg-[var(--negative-bg)] p-4">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--negative)]" />
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">{t("deniedTitle")}</p>
            <p className="text-xs text-[var(--text-secondary)]">{t("deniedDesc")}</p>
          </div>
        </div>
      )}

      {access === "ok" && view.kind === "list" && (
        <AdminUserListView onOpenUser={(id) => push({ kind: "user", id })} />
      )}
      {access === "ok" && view.kind === "user" && (
        <AdminUserView
          key={view.id}
          userId={view.id}
          onBack={back}
          onOpenGroup={(id) => push({ kind: "group", id })}
        />
      )}
      {access === "ok" && view.kind === "group" && (
        <AdminGroupView
          key={view.id}
          groupId={view.id}
          onBack={back}
          onOpenUser={(id) => push({ kind: "user", id })}
        />
      )}
    </AppShell>
  );
}
