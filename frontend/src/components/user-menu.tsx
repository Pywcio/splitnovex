"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/context/auth-context";
import { Link, usePathname, useRouter } from "@/i18n/navigation";

/** Inicjały do kółka: „Anna Nowak” -> „AN”, „anna” -> „A”. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0]?.[0] ?? "?");
  return letters.toUpperCase();
}

/**
 * Menu konta w prawym górnym rogu: nazwa użytkownika, a po rozwinięciu
 * e-mail, Ustawienia i Wyloguj.
 */
export function UserMenu() {
  const tNav = useTranslations("nav");
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Zamknięcie: klik poza menu, Esc (z powrotem fokusu na przycisk), zmiana strony
  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => setOpen(false), [pathname]);

  if (!user) return null;

  const itemClass =
    "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:bg-[var(--bg-subtle)] focus-visible:text-[var(--text-primary)] focus-visible:outline-none";

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={tNav("accountMenu")}
        className={`inline-flex h-8 max-w-[14rem] cursor-pointer items-center gap-2 rounded-md border pr-2 pl-1 text-xs font-medium transition-colors ${
          open
            ? "border-[var(--border-strong)] text-[var(--text-primary)]"
            : "border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        }`}
      >
        <span
          aria-hidden="true"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[var(--bg-subtle)] text-[10px] font-semibold text-[var(--text-primary)]"
        >
          {initials(user.name)}
        </span>
        <span className="hidden truncate sm:inline">{user.name}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-2 w-64 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-lg shadow-black/20"
        >
          <div className="px-2.5 pt-1.5 pb-2.5">
            <p className="truncate text-sm font-medium text-[var(--text-primary)]">{user.name}</p>
            <p className="truncate text-xs text-[var(--text-secondary)]" title={user.email}>
              {user.email}
            </p>
          </div>
          <div className="my-1 h-px bg-[var(--border-default)]" />
          <Link href="/settings" role="menuitem" className={itemClass}>
            <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
            {tNav("settings")}
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              logout();
              router.replace("/login");
            }}
            className={itemClass}
          >
            <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
            {tNav("logout")}
          </button>
        </div>
      )}
    </div>
  );
}
