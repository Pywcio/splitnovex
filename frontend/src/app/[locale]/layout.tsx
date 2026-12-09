import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { THEME_COLORS, themeInitScript } from "@/lib/theme";
import { AuthProvider } from "@/context/auth-context";
import { CookieNotice } from "@/components/legal/cookie-notice";
import { routing } from "@/i18n/routing";
import "../globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  variable: "--font-mono",
  display: "swap",
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "brand" });
  return {
    title: "SplitNoVEX",
    description: t("metaDescription"),
    applicationName: "SplitNoVEX",
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      ],
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
    },
    // iOS: uruchamianie z ekranu głównego jako osobna aplikacja (bez paska Safari)
    appleWebApp: { capable: true, title: "SplitNoVEX", statusBarStyle: "black" },
    other: { "apple-mobile-web-app-capable": "yes" },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: THEME_COLORS.dark,
  width: "device-width",
  initialScale: 1,
  // Pozwala użyć env(safe-area-inset-*) — dolne menu omija pasek gestów iPhone'a
  viewportFit: "cover",
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as "pl" | "en")) {
    notFound();
  }

  const messages = await getMessages();

  return (
    // suppressHydrationWarning: skrypt motywu zmienia klasę <html> przed hydratacją,
    // więc różnica serwer/klient jest celowa (dotyczy tylko atrybutów tego elementu)
    <html
      lang={locale}
      className={`dark ${plusJakarta.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen antialiased selection:bg-[var(--selection-bg)] selection:text-[var(--selection-fg)]">
        <NextIntlClientProvider messages={messages}>
          <AuthProvider>{children}</AuthProvider>
          <CookieNotice />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}