"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { Theme, THEME_COLORS, THEME_STORAGE_KEY } from "@/lib/theme";

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  root.classList.add(theme);
  // Pasek statusu telefonu / przeglądarki w kolorze tła aplikacji
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // np. tryb prywatny z zablokowanym storage — motyw działa do odświeżenia
  }
}

export function ThemeToggle() {
  const t = useTranslations("nav");
  // Na serwerze nie znamy motywu (jest w localStorage), więc ikonę pokazujemy po montażu
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const current: Theme = document.documentElement.classList.contains("light") ? "light" : "dark";
    setTheme(current);
    // Next.js może odtworzyć <meta name="theme-color"> przy nawigacji — ustawiamy go ponownie
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[current]);
  }, []);

  function toggle() {
    const next: Theme = theme === "light" ? "dark" : "light";
    applyTheme(next);
    setTheme(next);
  }

  const label = theme === "light" ? t("themeDark") : t("themeLight");

  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
    >
      {theme === "light" ? (
        <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />
      ) : theme === "dark" ? (
        <Sun className="h-3.5 w-3.5" strokeWidth={1.75} />
      ) : (
        <span className="h-3.5 w-3.5" />
      )}
    </button>
  );
}
