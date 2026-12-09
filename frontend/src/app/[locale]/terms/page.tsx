import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalShell } from "@/components/legal/legal-shell";
import { TermsEn, TermsPl } from "@/components/legal/terms-content";
import { getLegalInfo, getSiteUrl, LEGAL_UPDATED } from "@/lib/legal";

// Dane administratora czytamy z ENV przy każdym żądaniu (nie zapiekamy ich w obrazie przy buildzie)
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  const site = getSiteUrl();
  return {
    title: `${t("termsTitle")} · SplitNoVEX`,
    alternates: {
      canonical: `${site}${locale === "pl" ? "" : "/en"}/terms`,
      languages: { pl: `${site}/terms`, en: `${site}/en/terms` },
    },
  };
}

export default async function TermsPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  const info = getLegalInfo();
  return (
    <LegalShell title={t("termsTitle")} updated={LEGAL_UPDATED}>
      {locale === "pl" ? <TermsPl info={info} /> : <TermsEn info={info} />}
    </LegalShell>
  );
}
