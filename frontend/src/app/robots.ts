import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getSiteUrl } from "@/lib/legal";

/**
 * /robots.txt — wyszukiwarki indeksują tylko strony publiczne. Części aplikacji
 * po zalogowaniu i tak nic im nie pokażą, więc je wykluczamy, żeby nie marnować
 * "budżetu indeksowania". Subdomena admina: zakaz wszystkiego.
 * UWAGA: robots.txt to prośba, nie zabezpieczenie — panel admina chroni mTLS.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host") ?? "";
  if (host.startsWith("admin.")) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  const site = getSiteUrl();
  const privatePaths = ["/groups", "/friends", "/invites", "/invite", "/settings", "/verify-email", "/forgot-password"];
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...privatePaths, ...privatePaths.map((p) => `/en${p}`)],
    },
    sitemap: `${site}/sitemap.xml`,
  };
}
