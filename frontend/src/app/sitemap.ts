import type { MetadataRoute } from "next";
import { getSiteUrl, LEGAL_UPDATED } from "@/lib/legal";

// Adres serwisu z ENV w czasie działania, nie przy buildzie
export const dynamic = "force-dynamic";

/** /sitemap.xml — publiczne strony w obu językach, z odnośnikami hreflang między wersjami */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = getSiteUrl();
  const pages: { path: string; priority: number; lastModified?: string }[] = [
    { path: "/login", priority: 1 },
    { path: "/register", priority: 0.9 },
    { path: "/privacy", priority: 0.3, lastModified: LEGAL_UPDATED },
    { path: "/terms", priority: 0.3, lastModified: LEGAL_UPDATED },
  ];

  return pages.flatMap(({ path, priority, lastModified }) => {
    const languages = { pl: `${site}${path}`, en: `${site}/en${path}` };
    return (["pl", "en"] as const).map((lang) => ({
      url: languages[lang],
      lastModified,
      changeFrequency: "monthly" as const,
      priority: lang === "pl" ? priority : priority * 0.9,
      alternates: { languages },
    }));
  });
}
