"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, QrCode, Smartphone, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatMoney } from "@/lib/money";
import { buildTransferQr, formatAccount, formatPhone, QR_MAX_AMOUNT } from "@/lib/refund";
import { SuggestedTransfer } from "@/lib/types";

/**
 * Okno „Zwróć pieniądze”: kod QR do przelewu (standard ZBP — skanuje się go w aplikacji
 * banku) i/lub numer do przelewu BLIK na telefon. Pieniądze idą prosto z banku do banku,
 * aplikacja niczego nie pośredniczy — tylko podpowiada dane.
 */
export function RefundModal({
  transfer,
  currency,
  account,
  blikPhone,
  groupName,
  busy,
  markLabel,
  onMarkPaid,
  onClose,
}: {
  transfer: SuggestedTransfer;
  currency: string;
  account: string | null;
  blikPhone: string | null;
  groupName: string;
  busy: boolean;
  markLabel: string;
  onMarkPaid: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("expenses");
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const recipient = transfer.to_user.name;
  const title = `SplitNoVEX ${groupName}`;
  const amountText = (transfer.amount / 100).toFixed(2).replace(".", ",");

  useEffect(() => {
    if (!account) return;
    const data = buildTransferQr({ account, amount: transfer.amount, recipient, title });
    // SVG zamiast obrazka: ostry na każdym ekranie; kolory na sztywno (czarny na białym),
    // bo kamery banków gorzej czytają odwrócony kod w ciemnym motywie
    QRCode.toString(data, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#000000", light: "#ffffff" } })
      .then(setQrSvg)
      .catch(() => setQrSvg(null));
  }, [account, transfer.amount, recipient, title]);

  // Esc zamyka okno
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      // brak dostępu do schowka (np. HTTP) — użytkownik przepisze ręcznie
    }
  }

  const CopyRow = ({ id, label, value, copyValue }: { id: string; label: string; value: string; copyValue: string }) => (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-[11px] text-[var(--text-muted)]">{label}</p>
        <p className="font-mono-num truncate text-sm text-[var(--text-primary)]">{value}</p>
      </div>
      <button
        type="button"
        onClick={() => copy(id, copyValue)}
        aria-label={`${t("copy")}: ${label}`}
        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-default)] px-2.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
      >
        {copied === id ? <Check className="h-3.5 w-3.5 text-[var(--positive)]" /> : <Copy className="h-3.5 w-3.5" />}
        {copied === id ? t("copied") : t("copy")}
      </button>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--overlay)] p-0 sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("refundModalTitle", { name: recipient })}
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-xl border border-[var(--border-default)] bg-[var(--bg-surface)] sm:rounded-lg"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {t("refundModalTitle", { name: recipient })}
            </h2>
            <p className="font-mono-num mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
              {formatMoney(transfer.amount, currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("cancel")}
            className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {account && (
            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                <QrCode className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                {t("refundQr")}
              </h3>
              {qrSvg && (
                <div className="flex flex-col items-center gap-2">
                  <div
                    className="h-52 w-52 overflow-hidden rounded-lg bg-white p-1 [&>svg]:h-full [&>svg]:w-full"
                    // SVG generuje biblioteka qrcode z naszych danych (cyfry, kwota, nazwa bez znaków specjalnych)
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />
                  <p className="text-center text-[11px] text-[var(--text-muted)]">{t("refundQrHint")}</p>
                  {transfer.amount > QR_MAX_AMOUNT && (
                    <p className="text-center text-[11px] text-[var(--warning)]">{t("refundQrNoAmount")}</p>
                  )}
                </div>
              )}
              <div className="divide-y divide-[var(--border-default)] rounded-md border border-[var(--border-default)] px-3">
                <CopyRow id="acc" label={t("refundAccountLabel")} value={formatAccount(account)} copyValue={account} />
                <CopyRow id="amt" label={t("amountLabel")} value={`${amountText} ${currency}`} copyValue={amountText} />
                <CopyRow id="ttl" label={t("refundTransferTitle")} value={title} copyValue={title} />
              </div>
            </section>
          )}

          {blikPhone && (
            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                <Smartphone className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                {t("refundBlik")}
              </h3>
              <div className="divide-y divide-[var(--border-default)] rounded-md border border-[var(--border-default)] px-3">
                <CopyRow id="tel" label={t("refundPhoneLabel")} value={formatPhone(blikPhone)} copyValue={blikPhone} />
                {!account && (
                  <CopyRow id="amt2" label={t("amountLabel")} value={`${amountText} ${currency}`} copyValue={amountText} />
                )}
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{t("refundBlikHint")}</p>
            </section>
          )}

          <div className="space-y-2 border-t border-[var(--border-default)] pt-4">
            <p className="text-[11px] text-[var(--text-muted)]">{t("refundMarkHint")}</p>
            <button
              type="button"
              onClick={onMarkPaid}
              disabled={busy}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--accent-primary)] text-xs font-medium text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {markLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
