"use client";

import { useEffect, useState } from "react";
import { Bell, LogOut, Shield, Users, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { BrandMark } from "@/components/auth-shell";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/context/auth-context";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { apiFetch } from "@/lib/api";
import { FriendsOverview, InvitationItem } from "@/lib/types";

export function AppShell({ children }: { children: React.ReactNode }) {
  const tNav = useTranslations("nav");
  const locale = useLocale();
  const { user, loading, logout, updateLocale } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [friendReqCount, setFriendReqCount] = useState(0);
  const [inviteCount, setInviteCount] = useState(0);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
    } else if (!user.is_email_verified) {
      // Backend i tak odrzuci zapytania (403), więc od razu kierujemy na weryfikację
      router.replace("/verify-email");
    }
  }, [loading, user, router]);

  // Język interfejsu jest źródłem prawdy: jeśli w profilu zapisany jest inny
  // (np. zmiana na innym urządzeniu), aktualizujemy go, by maile pasowały do UI.
  useEffect(() => {
    if (user && user.locale !== locale) updateLocale(locale).catch(() => {});
  }, [user, locale, updateLocale]);

  useEffect(() => {
    if (!user?.is_email_verified) return;
    apiFetch<FriendsOverview>("/friends")
      .then((data) => setFriendReqCount(data.incoming_requests.length))
      .catch(() => {});
    apiFetch<InvitationItem[]>("/invitations/incoming")
      .then((data) => setInviteCount(data.length))
      .catch(() => {});
  }, [user, pathname]);

  if (loading || !user || !user.is_email_verified) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--text-primary)]" />
      </div>
    );
  }

  const navItems = [
    {
      href: "/",
      label: tNav("groups"),
      icon: Wallet,
      active: pathname === "/" || pathname.startsWith("/groups"),
      badge: 0,
    },
    {
      href: "/friends",
      label: tNav("friends"),
      icon: Users,
      active: pathname.startsWith("/friends"),
      badge: friendReqCount,
    },
    {
      href: "/invites",
      label: tNav("invites"),
      icon: Bell,
      active: pathname.startsWith("/invites"),
      badge: inviteCount,
    },
  ];

  // Zakładka panelu admina tylko dla głównego admina. Panel działa wyłącznie na
  // subdomenie admin.* (mTLS) — z głównej domeny prowadzimy tam pełnym adresem.
  const onAdminHost = window.location.hostname.startsWith("admin.");
  const adminPath = locale === "pl" ? "/admin" : `/${locale}/admin`;
  const adminItem = user.is_superadmin
    ? {
        href: onAdminHost
          ? "/admin"
          : `${window.location.protocol}//admin.${window.location.host}${adminPath}`,
        external: !onAdminHost,
        label: tNav("admin"),
        icon: Shield,
        active: pathname.startsWith("/admin"),
        badge: 0,
      }
    : null;
  const allItems = adminItem ? [...navItems, adminItem] : navItems;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      {/* Desktop & Mobile Top Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/95">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <Link href="/" className="hover:opacity-90">
              <BrandMark />
            </Link>

            <nav className="hidden items-center gap-1 sm:flex">
              {allItems.map((item) => {
                const Icon = item.icon;
                const LinkTag = "external" in item && item.external ? "a" : Link;
                return (
                  <LinkTag
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      item.active
                        ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{item.label}</span>
                    {item.badge > 0 && (
                      <span className="font-mono-num rounded bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-primary-fg)]">
                        {item.badge}
                      </span>
                    )}
                  </LinkTag>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <LocaleSwitcher />
            <ThemeToggle />
            <span className="hidden text-xs text-[var(--text-secondary)] md:inline">
              {user.email}
            </span>
            <button
              onClick={() => {
                logout();
                router.replace("/login");
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-default)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">{tNav("logout")}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main content (z marginesem dolnym pod mobilne menu) */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-8">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className={`fixed right-0 bottom-0 left-0 z-20 grid h-[calc(3.5rem+env(safe-area-inset-bottom))] ${adminItem ? "grid-cols-4" : "grid-cols-3"} border-t border-[var(--border-default)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] sm:hidden`}
      >
        {allItems.map((item) => {
          const Icon = item.icon;
          const LinkTag = "external" in item && item.external ? "a" : Link;
          return (
            <LinkTag
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                item.active
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <div className="relative">
                <Icon className="h-4 w-4" strokeWidth={1.75} />
                {item.badge > 0 && (
                  <span className="font-mono-num absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 text-[9px] font-bold text-[var(--accent-primary-fg)]">
                    {item.badge}
                  </span>
                )}
              </div>
              <span>{item.label}</span>
            </LinkTag>
          );
        })}
      </nav>
    </div>
  );
}