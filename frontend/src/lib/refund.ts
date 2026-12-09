/**
 * Zwrot pieniędzy: walidacja numeru konta i telefonu BLIK oraz treść kodu QR do przelewu.
 * Te same reguły sprawdza backend (schemas/expenses.py) — tu tylko po to, żeby od razu
 * pokazać czytelny błąd w formularzu.
 */

/** Numer rachunku -> 26 cyfr albo null, gdy format lub suma kontrolna się nie zgadza */
export function normalizeAccount(value: string): string | null {
  let digits = value.replace(/[\s-]/g, "").toUpperCase();
  if (digits.startsWith("PL")) digits = digits.slice(2);
  if (!/^\d{26}$/.test(digits)) return null;
  // IBAN mod 97: BBAN + "PL"(=2521) + cyfry kontrolne. Liczba ma 30 cyfr (za dużo dla
  // zwykłego Number), więc liczymy resztę cyfra po cyfrze: r = (r*10 + cyfra) % 97
  const rearranged = digits.slice(2) + "2521" + digits.slice(0, 2);
  let r = 0;
  for (const ch of rearranged) r = (r * 10 + Number(ch)) % 97;
  return r === 1 ? digits : null;
}

/** Telefon -> 9 cyfr (bez +48) albo null */
export function normalizePhone(value: string): string | null {
  let digits = value.replace(/[\s\-()]/g, "");
  if (digits.startsWith("+48")) digits = digits.slice(3);
  else if (digits.startsWith("0048")) digits = digits.slice(4);
  return /^[4-8]\d{8}$/.test(digits) ? digits : null;
}

/** 26 cyfr -> "12 3456 7890 1234 5678 9012 3456" */
export function formatAccount(digits: string): string {
  return `${digits.slice(0, 2)} ${digits.slice(2).replace(/(\d{4})(?=\d)/g, "$1 ")}`;
}

/** 9 cyfr -> "+48 600 123 456" */
export function formatPhone(digits: string): string {
  return `+48 ${digits.replace(/(\d{3})(?=\d)/g, "$1 ")}`;
}

/** Polskie znaki -> ASCII: nie każdy bank poprawnie czyta je z kodu QR */
function ascii(text: string): string {
  const map: Record<string, string> = {
    ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z",
    Ą: "A", Ć: "C", Ę: "E", Ł: "L", Ń: "N", Ó: "O", Ś: "S", Ź: "Z", Ż: "Z",
  };
  return text
    .replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (c) => map[c])
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\|/g, " ")
    .trim();
}

/** Największa kwota, jaką mieści pole kwoty w kodzie (6 cyfr w groszach) */
export const QR_MAX_AMOUNT = 999_999;

/**
 * Treść kodu QR wg rekomendacji Związku Banków Polskich (ta sama, co na fakturach):
 *   NIP | kraj | rachunek | kwota w groszach (6 cyfr) | odbiorca (≤20) | tytuł (≤32) | 3 pola rezerwowe
 * Większa kwota niż 9 999,99 zł się nie zmieści — wtedy pole zostaje puste i kwotę wpisuje się ręcznie.
 */
export function buildTransferQr(opts: {
  account: string;
  amount: number;
  recipient: string;
  title: string;
}): string {
  const amount = opts.amount > 0 && opts.amount <= QR_MAX_AMOUNT ? String(opts.amount).padStart(6, "0") : "";
  const recipient = ascii(opts.recipient).slice(0, 20);
  const title = ascii(opts.title).slice(0, 32);
  return `|PL|${opts.account}|${amount}|${recipient}|${title}|||`;
}
