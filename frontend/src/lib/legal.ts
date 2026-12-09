/**
 * Dane do Polityki prywatności i Regulaminu. Czytane z ENV w czasie działania
 * (nie przy buildzie), więc ten sam obraz Dockera działa u każdego, a dane
 * osobowe administratora nie trafiają do repozytorium. Ustawiasz je w .env.
 */
export type LegalInfo = {
  /** Kto jest administratorem danych: imię i nazwisko albo nazwa firmy */
  controllerName: string;
  /** Adres korespondencyjny (opcjonalny — wystarczy e-mail, ale RODO zaleca podać) */
  controllerAddress: string;
  /** E-mail do spraw danych osobowych i reklamacji */
  contactEmail: string;
  /** Dostawca serwera (np. "OVH SAS, Francja") */
  hostingProvider: string;
  /** Dostawca poczty wysyłającej maile (np. "OVH SAS, Francja") */
  emailProvider: string;
  /** Adres serwisu, np. https://splitnovex.pywcio.com */
  siteUrl: string;
  /** Czy logowanie przez Google jest włączone (wtedy opisujemy je w polityce) */
  googleLogin: boolean;
};

/** Data ostatniej zmiany dokumentów — zmień przy każdej aktualizacji treści */
export const LEGAL_UPDATED = "2026-12-09";

const env = (name: string) => (process.env[name] ?? "").trim();

export function getLegalInfo(): LegalInfo {
  return {
    controllerName: env("LEGAL_CONTROLLER_NAME"),
    controllerAddress: env("LEGAL_CONTROLLER_ADDRESS"),
    contactEmail: env("LEGAL_CONTACT_EMAIL"),
    hostingProvider: env("LEGAL_HOSTING_PROVIDER"),
    emailProvider: env("LEGAL_EMAIL_PROVIDER"),
    siteUrl: getSiteUrl(),
    googleLogin: env("GOOGLE_CLIENT_ID") !== "",
  };
}

/** Publiczny adres serwisu (bez końcowego /). Używany też przez robots.txt i sitemapę. */
export function getSiteUrl(): string {
  return (env("SITE_URL") || env("FRONTEND_URL") || "http://localhost:3000").replace(/\/+$/, "");
}
