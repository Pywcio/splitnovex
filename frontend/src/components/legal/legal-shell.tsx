import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { BrandMark } from "@/components/auth-shell";
import { LegalLinks } from "@/components/legal/legal-links";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Link } from "@/i18n/navigation";

/** Publiczny układ stron prawnych — dostępny bez logowania (np. dla Google OAuth i wyszukiwarek). */
export async function LegalShell({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  const t = await getTranslations("legal");
  const locale = await getLocale();
  const date = new Date(`${updated}T12:00:00Z`).toLocaleDateString(locale === "pl" ? "pl-PL" : "en-GB", {
    dateStyle: "long",
  });

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/95">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="hover:opacity-90">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          {t("backToApp")}
        </Link>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          {title}
        </h1>
        <p className="font-mono-num mt-1 text-xs text-[var(--text-muted)]">
          {t("lastUpdated", { date })}
        </p>
        <div className="mt-8 space-y-8">{children}</div>
      </main>

      <footer className="border-t border-[var(--border-default)]">
        <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}

/* ---------- Klocki do treści dokumentów ---------- */

export function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-3">
      <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
        {children}
      </div>
    </section>
  );
}

export function UL({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5 marker:text-[var(--text-muted)]">{children}</ul>;
}

export function OL({ children }: { children: React.ReactNode }) {
  return <ol className="list-decimal space-y-1.5 pl-5 marker:text-[var(--text-muted)]">{children}</ol>;
}

export function B({ children }: { children: React.ReactNode }) {
  return <strong className="font-medium text-[var(--text-primary)]">{children}</strong>;
}

export function Mail({ to }: { to: string }) {
  return (
    <a href={`mailto:${to}`} className="text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80">
      {to}
    </a>
  );
}

/** Tabela (np. lista cookies) — przewijana w poziomie na telefonie */
export function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
      <table className="w-full min-w-[540px] text-left text-xs">
        <thead className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-default)]">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={`px-3 py-2 align-top ${j === 0 ? "font-mono-num text-[var(--text-primary)]" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Wartość z .env albo widoczne ostrzeżenie dla właściciela serwisu, że trzeba ją uzupełnić.
 * Dzięki temu nie da się przeoczyć brakujących danych administratora.
 */
export function Val({ value, env }: { value: string; env: string }) {
  if (value) return <>{value}</>;
  return (
    <span className="rounded bg-[var(--negative)]/15 px-1.5 py-0.5 font-mono text-xs text-[var(--negative)]">
      [{env}]
    </span>
  );
}
