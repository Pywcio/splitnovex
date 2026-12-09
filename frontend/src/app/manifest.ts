import type { MetadataRoute } from "next";
import { THEME_COLORS } from "@/lib/theme";

/**
 * Manifest PWA — Next.js serwuje go pod /manifest.webmanifest.
 * start_url "/" przechodzi przez middleware next-intl, więc aplikacja
 * otworzy się w ostatnio wybranym języku (cookie NEXT_LOCALE).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SplitNoVEX",
    short_name: "SplitNoVEX",
    description: "Precyzyjny podział rachunków w grupach.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: THEME_COLORS.dark,
    theme_color: THEME_COLORS.dark,
    lang: "pl",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
