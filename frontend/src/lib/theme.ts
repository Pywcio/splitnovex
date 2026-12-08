// Wspólne dla serwera (layout) i klienta (ThemeToggle) — bez "use client",
// bo serwerowy layout musi dostać zwykły string, a nie referencję do modułu klienta.

export type Theme = "dark" | "light";
export const THEME_STORAGE_KEY = "theme";

/**
 * Skrypt wstrzykiwany do <head>: ustawia klasę motywu na <html> ZANIM przeglądarka
 * narysuje stronę. Bez niego użytkownik z jasnym motywem widziałby przez ułamek
 * sekundy ciemną stronę (tzw. FOUC — flash of unstyled content).
 */
export const themeInitScript = `try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark"){var c=document.documentElement.classList;c.remove("dark","light");c.add(t)}}catch(e){}`;
