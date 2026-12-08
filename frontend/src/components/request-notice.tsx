"use client";

import { Clock, X } from "lucide-react";
import { useTranslations } from "next-intl";

/** "pending" = wysłano prośbę do admina, "exists" = taka prośba już czeka */
export type RequestNotice = "pending" | "exists";

export function RequestNoticeBanner({
  notice,
  onShowRequests,
  onClose,
}: {
  notice: RequestNotice;
  onShowRequests: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("requests");
  return (
    <div
      role="status"
      className="mb-4 flex items-start justify-between gap-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3.5 py-2.5"
    >
      <div className="flex items-start gap-2.5">
        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
        <p className="text-xs text-[var(--text-primary)]">
          {notice === "pending" ? t("noticePending") : t("noticeExists")}{" "}
          <button
            type="button"
            onClick={onShowRequests}
            className="cursor-pointer font-medium underline underline-offset-4 hover:opacity-80"
          >
            {t("noticeShow")}
          </button>
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("close")}
        className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
