"use client";

import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import {
  DeleteAccountSection,
  EmailSection,
  NotificationsSection,
  PasswordSection,
  ProfileSection,
} from "@/components/settings-sections";

export default function SettingsPage() {
  const t = useTranslations("settings");

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl">
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">{t("title")}</h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{t("subtitle")}</p>
        </div>
        <div className="space-y-5">
          <ProfileSection />
          <EmailSection />
          <PasswordSection />
          <NotificationsSection />
          <DeleteAccountSection />
        </div>
      </div>
    </AppShell>
  );
}
