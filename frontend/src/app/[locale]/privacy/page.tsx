import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalShell } from "@/components/legal/legal-shell";
import { PrivacyEn, PrivacyPl } from "@/components/legal/privacy-content";
import { getLegalInfo, getSiteUrl, LEGAL_UPDATED } from "@/lib/legal";

// Dane administratora czytamy z ENV przy każdym żądaniu (nie zapiekamy ich w obrazie przy buildzie)
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  const site = getSiteUrl();
  return {
    title: `${t("privacyTitle")} · SplitNoVEX`,
    alternates: {
      canonical: `${site}${locale === "pl" ? "" : "/en"}/privacy`,
      languages: { pl: `${site}/privacy`, en: `${site}/en/privacy` },
    },
  };
}

export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  const info = getLegalInfo();
  return (
    <LegalShell title={t("privacyTitle")} updated={LEGAL_UPDATED}>
      {locale === "pl" ? <PrivacyPl info={info} /> : <PrivacyEn info={info} />}
    </LegalShell>
  );
}
