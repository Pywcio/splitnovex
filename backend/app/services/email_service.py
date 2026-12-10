import html
import logging
import smtplib
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr

import resend

from app.core.config import settings

logger = logging.getLogger("splitnovex.email")


def frontend_link(path: str, locale: str = "pl") -> str:
    """Pełny link do frontendu. PL jest domyślny (bez prefiksu), EN pod /en (next-intl "as-needed")."""
    prefix = "/en" if locale == "en" else ""
    return f"{settings.FRONTEND_URL.rstrip('/')}{prefix}{path}"


# ---------------------------------------------------------------------------
# Szablon HTML
# Zasady pod filtry antyspamowe: kompletny dokument (<head>, charset, <title>),
# jasne tło i wysoki kontrast tekstu, rozsądna ilość tekstu względem linków,
# widoczny pełny URL obok przycisku oraz stopka wyjaśniająca, skąd mail.
# ---------------------------------------------------------------------------

_FOOTER = {
    "pl": "Wiadomość wysłana automatycznie przez SplitNoVEX ({app_url}).",
    "en": "This message was sent automatically by SplitNoVEX ({app_url}).",
}


def _render_html(
    locale: str,
    title: str,
    paragraphs: list[str],
    reason: str,
    code: str | None = None,
    button: tuple[str, str] | None = None,
) -> str:
    """Wszystkie argumenty tekstowe muszą być już zescapowane (html.escape)."""
    lang = "en" if locale == "en" else "pl"
    app_url = html.escape(settings.FRONTEND_URL.rstrip("/"), quote=True)

    body = "".join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#27272a;">{p}</p>'
        for p in paragraphs
    )
    if code:
        body += (
            '<p style="margin:20px 0;padding:14px;background:#f4f4f5;border:1px solid #e4e4e7;'
            "border-radius:6px;text-align:center;font-family:Consolas,Menlo,monospace;"
            f'font-size:28px;font-weight:700;letter-spacing:6px;color:#09090b;">{code}</p>'
        )
    if button:
        label, url = button
        body += (
            '<p style="margin:22px 0 8px;">'
            f'<a href="{url}" style="display:inline-block;padding:11px 20px;background:#18181b;'
            'color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">'
            f"{label}</a></p>"
            f'<p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#52525b;word-break:break-all;">'
            f'<a href="{url}" style="color:#52525b;">{url}</a></p>'
        )

    footer = _FOOTER[lang].format(app_url=f'<a href="{app_url}" style="color:#52525b;">{app_url}</a>')

    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
</head>
<body style="margin:0;padding:32px 16px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;padding:28px;">
<p style="margin:0 0 20px;font-size:15px;font-weight:700;color:#09090b;">SplitNoVEX</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;font-weight:600;color:#09090b;">{title}</h1>
{body}
<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e4e4e7;font-size:13px;line-height:1.5;color:#52525b;">{reason}<br>{footer}</p>
</div>
</body>
</html>"""


def _plain_text(paragraphs: list[str], reason: str, code: str | None = None, link: str | None = None) -> str:
    """Wersja tekstowa (multipart/alternative) — argumenty BEZ escapowania HTML."""
    parts = list(paragraphs)
    if code:
        parts.append(code)
    if link:
        parts.append(link)
    parts.append("--")
    parts.append(reason)
    parts.append(f"SplitNoVEX - {settings.FRONTEND_URL.rstrip('/')}")
    return "\n\n".join(parts)


# ---------------------------------------------------------------------------
# Wysyłka
# ---------------------------------------------------------------------------


def _sender_domain() -> str:
    _, addr = parseaddr(settings.EMAIL_FROM)
    return addr.rsplit("@", 1)[-1] if "@" in addr else "localhost"


# Prefiks zanonimizowanego adresu usuniętego konta — na taki adres nigdy nic nie wysyłamy
DELETED_EMAIL_PREFIX = "deleted-"


def is_deleted_address(email: str) -> bool:
    return email.lower().startswith(DELETED_EMAIL_PREFIX)


def send_email(to_email: str, subject: str, html_content: str, text_content: str) -> None:
    if is_deleted_address(to_email):
        return
    provider = settings.EMAIL_PROVIDER.strip().lower()

    if provider == "console":
        print("=" * 60)
        print(f"[EMAIL CONSOLE] To: {to_email}")
        print(f"[EMAIL CONSOLE] Subject: {subject}")
        print(text_content)
        print("=" * 60)
        return

    if provider == "resend":
        if not settings.RESEND_API_KEY:
            logger.error("RESEND_API_KEY is not configured")
            return
        resend.api_key = settings.RESEND_API_KEY
        resend.Emails.send(
            {
                "from": settings.EMAIL_FROM,
                "to": [to_email],
                "subject": subject,
                "html": html_content,
                "text": text_content,
            }
        )
        return

    if provider == "smtp":
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings.EMAIL_FROM
        msg["To"] = to_email
        # Własne Date i Message-ID w domenie nadawcy (zamiast doklejanych przez serwer OVH)
        msg["Date"] = formatdate(usegmt=True)
        msg["Message-ID"] = make_msgid(domain=_sender_domain())
        msg.set_content(text_content)
        msg.add_alternative(html_content, subtype="html")

        try:
            if settings.SMTP_USE_SSL:
                with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                    if settings.SMTP_USER and settings.SMTP_PASSWORD:
                        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                    if settings.SMTP_USE_TLS:
                        server.starttls()
                    if settings.SMTP_USER and settings.SMTP_PASSWORD:
                        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                    server.send_message(msg)
        except Exception as exc:
            logger.exception("Failed to send SMTP email to %s: %s", to_email, exc)
        return

    logger.warning("Unknown EMAIL_PROVIDER=%s", provider)


# ---------------------------------------------------------------------------
# Konkretne wiadomości
# ---------------------------------------------------------------------------


def send_verification_code_email(to_email: str, name: str, code: str, locale: str = "pl") -> None:
    n = html.escape(name)
    if locale == "en":
        subject = "Confirm your SplitNoVEX email address"
        title = "Confirm your email address"
        p_html = [
            f"Hi {n},",
            "thanks for signing up for SplitNoVEX. Enter the code below in the app to confirm your email address. The code is valid for 15 minutes.",
        ]
        p_text = [f"Hi {name},", p_html[1]]
        reason = f"You received this email because an account was created for {to_email}. If it wasn't you, just ignore this message."
    else:
        subject = "Potwierdź adres e-mail w SplitNoVEX"
        title = "Potwierdź swój adres e-mail"
        p_html = [
            f"Cześć {n},",
            "dziękujemy za założenie konta w SplitNoVEX. Wpisz poniższy kod w aplikacji, aby potwierdzić adres e-mail. Kod jest ważny przez 15 minut.",
        ]
        p_text = [f"Cześć {name},", p_html[1]]
        reason = f"Otrzymujesz tę wiadomość, bo na adres {to_email} założono konto. Jeśli to nie Ty, po prostu ją zignoruj."

    send_email(
        to_email,
        subject,
        _render_html(locale, title, p_html, html.escape(reason), code=code),
        _plain_text(p_text, reason, code=code),
    )


def send_password_reset_email(to_email: str, name: str, code: str, locale: str = "pl") -> None:
    n = html.escape(name)
    if locale == "en":
        subject = "Your SplitNoVEX password reset code"
        title = "Reset your password"
        p_html = [
            f"Hi {n},",
            "we received a request to reset your SplitNoVEX password. Enter the code below in the app to set a new password. The code is valid for 15 minutes.",
        ]
        p_text = [f"Hi {name},", p_html[1]]
        reason = "If you didn't request a password reset, ignore this email — your password stays unchanged."
    else:
        subject = "Kod do zmiany hasła w SplitNoVEX"
        title = "Zmiana hasła"
        p_html = [
            f"Cześć {n},",
            "otrzymaliśmy prośbę o zresetowanie hasła do Twojego konta SplitNoVEX. Wpisz poniższy kod w aplikacji, aby ustawić nowe hasło. Kod jest ważny przez 15 minut.",
        ]
        p_text = [f"Cześć {name},", p_html[1]]
        reason = "Jeśli to nie Ty prosiłeś(-aś) o zmianę hasła, zignoruj tę wiadomość — hasło pozostanie bez zmian."

    send_email(
        to_email,
        subject,
        _render_html(locale, title, p_html, html.escape(reason), code=code),
        _plain_text(p_text, reason, code=code),
    )


def send_password_change_required_email(to_email: str, name: str, code: str, locale: str = "pl") -> None:
    """Administrator wymusił zmianę hasła — kod do ustawienia nowego hasła."""
    n = html.escape(name)
    if locale == "en":
        subject = "Password change required in SplitNoVEX"
        title = "Password change required"
        p_html = [
            f"Hi {n},",
            "the SplitNoVEX administrator requires you to change your password. You have been signed out on all devices. Sign in again and enter the code below together with a new password. The code is valid for 15 minutes.",
        ]
        p_text = [f"Hi {name},", p_html[1]]
        reason = "This is a security action taken by the SplitNoVEX administrator for your account."
    else:
        subject = "Wymagana zmiana hasła w SplitNoVEX"
        title = "Wymagana zmiana hasła"
        p_html = [
            f"Cześć {n},",
            "administrator SplitNoVEX wymaga zmiany hasła do Twojego konta. Zostałeś(-aś) wylogowany(-a) na wszystkich urządzeniach. Zaloguj się ponownie i wpisz poniższy kod razem z nowym hasłem. Kod jest ważny przez 15 minut.",
        ]
        p_text = [f"Cześć {name},", p_html[1]]
        reason = "To działanie bezpieczeństwa wykonane przez administratora SplitNoVEX dla Twojego konta."

    send_email(
        to_email,
        subject,
        _render_html(locale, title, p_html, html.escape(reason), code=code),
        _plain_text(p_text, reason, code=code),
    )


def send_admin_message_email(to_email: str, name: str, subject: str, message: str, locale: str = "pl") -> None:
    """Wiadomość od administratora. Treść jest escapowana — admin nie wstrzyknie HTML."""
    greeting = f"Hi {name}," if locale == "en" else f"Cześć {name},"
    paragraphs = [p.strip() for p in message.replace("\r\n", "\n").split("\n\n") if p.strip()]
    p_html = [html.escape(greeting)] + [html.escape(p).replace("\n", "<br>") for p in paragraphs]
    reason = (
        "This message was sent by the SplitNoVEX administrator."
        if locale == "en"
        else "Tę wiadomość wysłał administrator SplitNoVEX."
    )
    send_email(
        to_email,
        f"SplitNoVEX: {subject}",
        _render_html(locale, html.escape(subject), p_html, html.escape(reason)),
        _plain_text([greeting, *paragraphs], reason),
    )


def send_group_invitation_email(
    to_email: str, inviter_name: str, group_name: str, invite_url: str, locale: str = "pl"
) -> None:
    inv = html.escape(inviter_name)
    grp = html.escape(group_name)
    url = html.escape(invite_url, quote=True)
    if locale == "en":
        subject = f"{inviter_name} invited you to the group {group_name} on SplitNoVEX"
        title = f"Invitation to the group {grp}"
        p_html = [
            f"<strong>{inv}</strong> invited you to the group <strong>{grp}</strong> on SplitNoVEX — an app for splitting shared expenses with friends.",
            "Open the invitation to join the group. If you don't have an account yet, you can create one with this email address. The invitation is valid for 7 days.",
        ]
        p_text = [
            f"{inviter_name} invited you to the group {group_name} on SplitNoVEX — an app for splitting shared expenses with friends.",
            p_html[1],
        ]
        label = "Open invitation"
        reason = f"You received this email because {inviter_name} entered your address ({to_email}) in SplitNoVEX."
    else:
        subject = f"{inviter_name} zaprasza Cię do grupy {group_name} w SplitNoVEX"
        title = f"Zaproszenie do grupy {grp}"
        p_html = [
            f"<strong>{inv}</strong> zaprasza Cię do grupy <strong>{grp}</strong> w SplitNoVEX — aplikacji do dzielenia wspólnych wydatków ze znajomymi.",
            "Otwórz zaproszenie, aby dołączyć do grupy. Jeśli nie masz jeszcze konta, założysz je na ten adres e-mail. Zaproszenie jest ważne 7 dni.",
        ]
        p_text = [
            f"{inviter_name} zaprasza Cię do grupy {group_name} w SplitNoVEX — aplikacji do dzielenia wspólnych wydatków ze znajomymi.",
            p_html[1],
        ]
        label = "Otwórz zaproszenie"
        reason = f"Otrzymujesz tę wiadomość, bo {inviter_name} podał(a) Twój adres ({to_email}) w SplitNoVEX."

    send_email(
        to_email,
        subject,
        _render_html(locale, title, p_html, html.escape(reason), button=(label, url)),
        _plain_text(p_text, reason, link=invite_url),
    )


def send_friend_request_email(
    to_email: str, sender_name: str, sender_email: str, friends_url: str, locale: str = "pl"
) -> None:
    s_name = html.escape(sender_name)
    s_mail = html.escape(sender_email)
    url = html.escape(friends_url, quote=True)
    if locale == "en":
        subject = f"{sender_name} sent you a friend request on SplitNoVEX"
        title = "New friend request"
        p_html = [
            f"<strong>{s_name}</strong> ({s_mail}) sent you a friend request on SplitNoVEX.",
            "Once you accept it, you'll be able to add each other to groups and split expenses.",
        ]
        p_text = [f"{sender_name} ({sender_email}) sent you a friend request on SplitNoVEX.", p_html[1]]
        label = "Review request"
        reason = f"You received this email because {sender_name} entered your address ({to_email}) in SplitNoVEX."
    else:
        subject = f"{sender_name} zaprasza Cię do znajomych w SplitNoVEX"
        title = "Nowe zaproszenie do znajomych"
        p_html = [
            f"<strong>{s_name}</strong> ({s_mail}) zaprasza Cię do znajomych w SplitNoVEX.",
            "Po akceptacji będziecie mogli dodawać się nawzajem do grup i dzielić wydatki.",
        ]
        p_text = [f"{sender_name} ({sender_email}) zaprasza Cię do znajomych w SplitNoVEX.", p_html[1]]
        label = "Zobacz zaproszenie"
        reason = f"Otrzymujesz tę wiadomość, bo {sender_name} podał(a) Twój adres ({to_email}) w SplitNoVEX."

    send_email(
        to_email,
        subject,
        _render_html(locale, title, p_html, html.escape(reason), button=(label, url)),
        _plain_text(p_text, reason, link=friends_url),
    )


def _money(grosze: int | None, currency: str) -> str:
    if grosze is None:
        return "?"
    sign = "-" if grosze < 0 else ""
    zl, gr = divmod(abs(int(grosze)), 100)
    return f"{sign}{zl:,}".replace(",", " ") + f",{gr:02d} {currency}"


def describe_request_text(request_type: str, d: dict, currency: str, locale: str = "pl") -> str:
    """Jednozdaniowy opis prośby (bez HTML) — używany w mailu."""
    m = lambda key: _money(d.get(key), currency)  # noqa: E731
    pl = {
        "EXPENSE_CREATE": f"Nowy wydatek „{d.get('title')}” na {m('amount')}",
        "EXPENSE_UPDATE": f"Zmiana wydatku „{d.get('old_title')}” ({m('old_amount')}) na „{d.get('title')}” ({m('amount')})",
        "EXPENSE_DELETE": f"Usunięcie wydatku „{d.get('title')}” ({m('amount')})",
        "SETTLEMENT_CREATE": f"Spłata {d.get('from_name')} → {d.get('to_name')}: {m('amount')}",
        "SETTLEMENT_DELETE": f"Cofnięcie spłaty {d.get('from_name')} → {d.get('to_name')}: {m('amount')}",
        "MEMBER_ADD": f"Dodanie do grupy: {d.get('name')} ({d.get('email')})",
        "MEMBER_INVITE": f"Zaproszenie do grupy dla {d.get('email')}",
    }
    en = {
        "EXPENSE_CREATE": f"New expense “{d.get('title')}” for {m('amount')}",
        "EXPENSE_UPDATE": f"Change expense “{d.get('old_title')}” ({m('old_amount')}) to “{d.get('title')}” ({m('amount')})",
        "EXPENSE_DELETE": f"Delete expense “{d.get('title')}” ({m('amount')})",
        "SETTLEMENT_CREATE": f"Payment {d.get('from_name')} → {d.get('to_name')}: {m('amount')}",
        "SETTLEMENT_DELETE": f"Undo payment {d.get('from_name')} → {d.get('to_name')}: {m('amount')}",
        "MEMBER_ADD": f"Add to group: {d.get('name')} ({d.get('email')})",
        "MEMBER_INVITE": f"Invite {d.get('email')} to the group",
    }
    return (en if locale == "en" else pl).get(request_type, request_type)


_CHANGE_LABELS = {
    "pl": {
        "title": "Nazwa",
        "amount": "Kwota",
        "paid_by_name": "Zapłacił(a)",
        "split_type": "Sposób podziału",
        "expense_date": "Data",
        "share": "Udział: {name}",
        "none": "brak",
        "split": {"EQUAL": "po równo", "WEIGHT": "wagi", "EXACT": "dokładne kwoty", "PERCENTAGE": "procenty"},
    },
    "en": {
        "title": "Title",
        "amount": "Amount",
        "paid_by_name": "Paid by",
        "split_type": "Split",
        "expense_date": "Date",
        "share": "Share: {name}",
        "none": "none",
        "split": {"EQUAL": "equally", "WEIGHT": "weights", "EXACT": "exact amounts", "PERCENTAGE": "percentages"},
    },
}


def describe_changes_lines(changes: list[dict], currency: str, locale: str = "pl") -> list[str]:
    """Zmiany wydatku jako linie „Pole: było → będzie” (do maila)."""
    L = _CHANGE_LABELS["en" if locale == "en" else "pl"]

    def fmt(field: str, value) -> str:
        if value is None:
            return L["none"]
        if field in ("amount", "share"):
            return _money(value, currency)
        if field == "split_type":
            return L["split"].get(value, value)
        if field == "expense_date":
            return str(value)[:10]
        return str(value)

    lines = []
    for c in changes:
        label = L["share"].format(name=c.get("name")) if c["field"] == "share" else L[c["field"]]
        lines.append(f"{label}: {fmt(c['field'], c.get('before'))} → {fmt(c['field'], c.get('after'))}")
    return lines


def send_group_request_email(
    to_email: str,
    requester_name: str,
    group_name: str,
    currency: str,
    request_type: str,
    details: dict,
    requests_url: str,
    locale: str = "pl",
) -> None:
    summary = describe_request_text(request_type, details, currency, locale)
    change_lines = describe_changes_lines(details.get("changes") or [], currency, locale)
    req_h, grp_h, sum_h = html.escape(requester_name), html.escape(group_name), html.escape(summary)
    url = html.escape(requests_url, quote=True)
    if locale == "en":
        subject = f"{requester_name} is asking for approval in {group_name}"
        title = "New request to approve"
        p_html = [
            f"<strong>{req_h}</strong> sent a request in the group <strong>{grp_h}</strong>:",
            f"<strong>{sum_h}</strong>",
            "As a group admin you can approve or reject it on the Requests tab.",
        ]
        if change_lines:
            p_html.insert(2, "What changes:<br>" + "<br>".join("• " + html.escape(x) for x in change_lines))
        p_text = [f"{requester_name} sent a request in the group {group_name}:", summary, *change_lines, p_html[-1]]
        label = "Review request"
        reason = "You received this email because you are an admin of this group in SplitNoVEX."
    else:
        subject = f"{requester_name} prosi o akceptację w grupie {group_name}"
        title = "Nowa prośba do akceptacji"
        p_html = [
            f"<strong>{req_h}</strong> wysłał(a) prośbę w grupie <strong>{grp_h}</strong>:",
            f"<strong>{sum_h}</strong>",
            "Jako admin grupy możesz ją zatwierdzić lub odrzucić w zakładce Prośby.",
        ]
        if change_lines:
            p_html.insert(2, "Co się zmienia:<br>" + "<br>".join("• " + html.escape(x) for x in change_lines))
        p_text = [f"{requester_name} wysłał(a) prośbę w grupie {group_name}:", summary, *change_lines, p_html[-1]]
        label = "Zobacz prośbę"
        reason = "Otrzymujesz tę wiadomość, bo jesteś adminem tej grupy w SplitNoVEX."

    send_email(
        to_email,
        subject,
        _render_html(locale, title, p_html, html.escape(reason), button=(label, url)),
        _plain_text(p_text, reason, link=requests_url),
    )


# ---------------------------------------------------------------------------
# Ustawienia konta (zawsze wysyłane — to maile bezpieczeństwa)
# ---------------------------------------------------------------------------


def _send_code_email(to_email: str, locale: str, subject: str, title: str, paragraphs: list[str], reason: str, code: str) -> None:
    """Wspólny szablon maila z kodem. `paragraphs` to czysty tekst — escapujemy go tutaj."""
    send_email(
        to_email,
        subject,
        _render_html(locale, html.escape(title), [html.escape(p) for p in paragraphs], html.escape(reason), code=code),
        _plain_text(paragraphs, reason, code=code),
    )


def _send_notice_email(to_email: str, locale: str, subject: str, title: str, paragraphs: list[str], reason: str) -> None:
    send_email(
        to_email,
        subject,
        _render_html(locale, html.escape(title), [html.escape(p) for p in paragraphs], html.escape(reason)),
        _plain_text(paragraphs, reason),
    )


def send_email_change_code_email(to_email: str, name: str, code: str, locale: str = "pl") -> None:
    """Kod na NOWY adres — potwierdza, że użytkownik ma do niego dostęp."""
    if locale == "en":
        _send_code_email(
            to_email, locale, "Confirm your new SplitNoVEX email address", "Confirm your new email address",
            [f"Hi {name},", "you asked to change the email address of your SplitNoVEX account to this one. Enter the code below in the app to confirm. The code is valid for 15 minutes."],
            "If you didn't request this change, ignore this email — nothing will change.", code,
        )
    else:
        _send_code_email(
            to_email, locale, "Potwierdź nowy adres e-mail w SplitNoVEX", "Potwierdź nowy adres e-mail",
            [f"Cześć {name},", "poprosiłeś(-aś) o zmianę adresu e-mail konta SplitNoVEX na ten adres. Wpisz poniższy kod w aplikacji, aby to potwierdzić. Kod jest ważny przez 15 minut."],
            "Jeśli to nie Ty, zignoruj tę wiadomość — nic się nie zmieni.", code,
        )


def send_email_changed_notice_email(to_email: str, name: str, new_email: str, locale: str = "pl") -> None:
    """Informacja na STARY adres — gdyby zmiany dokonał ktoś inny, właściciel się dowie."""
    if locale == "en":
        _send_notice_email(
            to_email, locale, "Your SplitNoVEX email address was changed", "Email address changed",
            [f"Hi {name},", f"the email address of your SplitNoVEX account was changed to {new_email}. From now on, sign in and receive messages at the new address."],
            "If you didn't make this change, contact the SplitNoVEX administrator right away.",
        )
    else:
        _send_notice_email(
            to_email, locale, "Adres e-mail w SplitNoVEX został zmieniony", "Adres e-mail został zmieniony",
            [f"Cześć {name},", f"adres e-mail Twojego konta SplitNoVEX został zmieniony na {new_email}. Od teraz logujesz się i dostajesz wiadomości na nowy adres."],
            "Jeśli to nie Ty zmieniłeś(-aś) adres, natychmiast skontaktuj się z administratorem SplitNoVEX.",
        )


def send_account_exists_email(to_email: str, name: str, locale: str = "pl") -> None:
    """Ktoś próbował założyć konto na zajęty adres. Strona rejestracji odpowiada wtedy
    tak samo jak przy nowym koncie (brak enumeracji kont) — prawdziwą informację
    dostaje tylko właściciel skrzynki."""
    login, forgot = frontend_link("/login", locale), frontend_link("/forgot-password", locale)
    if locale == "en":
        _send_notice_email(
            to_email, locale, "You already have a SplitNoVEX account", "You already have an account",
            [f"Hi {name},", "someone (probably you) tried to create a SplitNoVEX account with this email address, but an account already exists. No new account was created.",
             f"Sign in: {login}", f"Forgot your password? Reset it here: {forgot}"],
            "If it wasn't you, you can ignore this email — your account hasn't changed.",
        )
    else:
        _send_notice_email(
            to_email, locale, "Masz już konto w SplitNoVEX", "Masz już konto",
            [f"Cześć {name},", "ktoś (prawdopodobnie Ty) próbował założyć konto SplitNoVEX na ten adres e-mail, ale konto już istnieje. Nowe konto nie zostało utworzone.",
             f"Zaloguj się: {login}", f"Nie pamiętasz hasła? Zresetuj je tutaj: {forgot}"],
            "Jeśli to nie Ty, zignoruj tę wiadomość — Twoje konto się nie zmieniło.",
        )


def send_password_change_code_email(to_email: str, name: str, code: str, locale: str = "pl") -> None:
    if locale == "en":
        _send_code_email(
            to_email, locale, "Confirm your SplitNoVEX password change", "Confirm password change",
            [f"Hi {name},", "you asked to change your SplitNoVEX password in the settings. Enter the code below in the app to confirm. After the change you'll be signed out on your other devices. The code is valid for 15 minutes."],
            "If you didn't request this, ignore this email — your password stays unchanged — and consider changing it, since someone may be using your session.", code,
        )
    else:
        _send_code_email(
            to_email, locale, "Potwierdź zmianę hasła w SplitNoVEX", "Potwierdź zmianę hasła",
            [f"Cześć {name},", "poprosiłeś(-aś) w ustawieniach o zmianę hasła do konta SplitNoVEX. Wpisz poniższy kod w aplikacji, aby ją potwierdzić. Po zmianie zostaniesz wylogowany(-a) na pozostałych urządzeniach. Kod jest ważny przez 15 minut."],
            "Jeśli to nie Ty, zignoruj tę wiadomość — hasło pozostanie bez zmian — i rozważ jego zmianę, bo ktoś może korzystać z Twojej sesji.", code,
        )


def send_account_delete_code_email(to_email: str, name: str, code: str, locale: str = "pl") -> None:
    if locale == "en":
        _send_code_email(
            to_email, locale, "Confirm deleting your SplitNoVEX account", "Confirm account deletion",
            [f"Hi {name},", "you asked to permanently delete your SplitNoVEX account. Enter the code below in the app to confirm. This cannot be undone. The code is valid for 15 minutes."],
            "If you didn't request this, ignore this email — your account stays as it is.", code,
        )
    else:
        _send_code_email(
            to_email, locale, "Potwierdź usunięcie konta SplitNoVEX", "Potwierdź usunięcie konta",
            [f"Cześć {name},", "poprosiłeś(-aś) o trwałe usunięcie konta SplitNoVEX. Wpisz poniższy kod w aplikacji, aby to potwierdzić. Tej operacji nie da się cofnąć. Kod jest ważny przez 15 minut."],
            "Jeśli to nie Ty, zignoruj tę wiadomość — konto pozostanie bez zmian.", code,
        )


def send_account_deleted_email(to_email: str, name: str, locale: str = "pl") -> None:
    if locale == "en":
        _send_notice_email(
            to_email, locale, "Your SplitNoVEX account has been deleted", "Account deleted",
            [f"Hi {name},", "your SplitNoVEX account has been permanently deleted. Your personal data was removed; in groups' history you now appear as \"Deleted account\", so other members' balances stay correct."],
            "This is the last message you'll receive from SplitNoVEX.",
        )
    else:
        _send_notice_email(
            to_email, locale, "Twoje konto SplitNoVEX zostało usunięte", "Konto usunięte",
            [f"Cześć {name},", "Twoje konto SplitNoVEX zostało trwale usunięte. Dane osobowe zostały skasowane, a w historii grup widniejesz teraz jako „Usunięte konto”, dzięki czemu salda pozostałych osób się zgadzają."],
            "To ostatnia wiadomość, jaką otrzymasz od SplitNoVEX.",
        )


def send_refund_request_email(
    to_email: str,
    requester_name: str,
    group_name: str,
    amount: int,
    currency: str,
    wants_qr: bool,
    wants_blik: bool,
    url: str,
    locale: str = "pl",
) -> None:
    """Dłużnik prosi wierzyciela o numer rachunku / telefon BLIK, żeby oddać pieniądze."""
    r_name, g_name = html.escape(requester_name), html.escape(group_name)
    money = _money(amount, currency)
    if locale == "en":
        methods = " or ".join(m for m, on in (("a bank transfer (QR code)", wants_qr), ("a BLIK phone transfer", wants_blik)) if on)
        subject = f"{requester_name} wants to pay you back on SplitNoVEX"
        title = "Add your repayment details"
        lead = f"wants to pay you back {money} in the group"
        p2 = f"They'd prefer {methods}. Add your account number or BLIK phone number in the group and they'll see it right away."
        label = "Add repayment details"
        reason = f"You received this email because {requester_name} owes you money in the group “{group_name}”. You can turn these emails off in Settings."
    else:
        methods = " lub ".join(m for m, on in (("przelewem (kod QR)", wants_qr), ("BLIK-iem na telefon", wants_blik)) if on)
        subject = f"{requester_name} chce oddać Ci pieniądze w SplitNoVEX"
        title = "Podaj dane do zwrotu"
        lead = f"chce oddać Ci {money} w grupie"
        p2 = f"Najchętniej {methods}. Podaj numer rachunku albo telefon BLIK w grupie — od razu go zobaczy."
        label = "Podaj dane do zwrotu"
        reason = f"Otrzymujesz tę wiadomość, bo {requester_name} ma wobec Ciebie dług w grupie „{group_name}”. Te maile wyłączysz w Ustawieniach."
    qo, qc = ("“", "”") if locale == "en" else ("„", "”")
    p_html = [f"<strong>{r_name}</strong> {html.escape(lead)} <strong>{qo}{g_name}{qc}</strong>.", html.escape(p2)]
    p_text = [f"{requester_name} {lead} {qo}{group_name}{qc}.", p2]
    send_email(
        to_email,
        subject,
        _render_html(locale, title, p_html, html.escape(reason), button=(label, html.escape(url, quote=True))),
        _plain_text(p_text, reason, link=url),
    )
