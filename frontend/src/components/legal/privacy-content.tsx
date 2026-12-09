import { B, Mail, Section, Table, UL, Val } from "@/components/legal/legal-shell";
import type { LegalInfo } from "@/lib/legal";

/*
 * Polityka prywatności — opisuje to, co aplikacja RZECZYWIŚCIE robi.
 * Zmieniasz działanie aplikacji (nowe dane, nowa usługa zewnętrzna, analityka)?
 * Zaktualizuj ten tekst i LEGAL_UPDATED w src/lib/legal.ts.
 */

function Controller({ info }: { info: LegalInfo }) {
  return (
    <>
      <B>
        <Val value={info.controllerName} env="LEGAL_CONTROLLER_NAME" />
      </B>
      {info.controllerAddress && <>, {info.controllerAddress}</>}
      {", e-mail: "}
      {info.contactEmail ? <Mail to={info.contactEmail} /> : <Val value="" env="LEGAL_CONTACT_EMAIL" />}
    </>
  );
}

function Contact({ info }: { info: LegalInfo }) {
  return info.contactEmail ? <Mail to={info.contactEmail} /> : <Val value="" env="LEGAL_CONTACT_EMAIL" />;
}

/* ============================== PL ============================== */

export function PrivacyPl({ info }: { info: LegalInfo }) {
  return (
    <>
      <Section title="1. Kto jest administratorem Twoich danych">
        <p>
          Administratorem danych osobowych przetwarzanych w serwisie SplitNoVEX ({info.siteUrl}) jest{" "}
          <Controller info={info} />. W każdej sprawie dotyczącej Twoich danych napisz na ten adres.
        </p>
        <p>
          Dokument spełnia obowiązek informacyjny z art. 13 i 14 RODO (Rozporządzenie Parlamentu Europejskiego
          i Rady (UE) 2016/679).
        </p>
      </Section>

      <Section title="2. Jakie dane przetwarzamy">
        <UL>
          <li>
            <B>Konto:</B> nazwa (imię lub pseudonim), adres e-mail, hasło — przechowywane wyłącznie jako
            skrót kryptograficzny (Argon2), nigdy jawnie; wybrany język, ustawienia powiadomień oraz data
            i wersja zaakceptowanego Regulaminu.
          </li>
          {info.googleLogin && (
            <li>
              <B>Logowanie przez Google:</B> jeśli z niego korzystasz, Google przekazuje nam Twój adres e-mail,
              imię i nazwisko oraz stały identyfikator konta Google. Nie dostajemy hasła ani dostępu do innych
              danych z Twojego konta Google.
            </li>
          )}
          <li>
            <B>Rozliczenia:</B> grupy, ich nazwy i opisy, wydatki (nazwa, kwota, data, kto zapłacił, podział),
            spłaty oraz prośby o zmiany wysyłane do administratorów grup.
          </li>
          <li>
            <B>Dane do zwrotu (opcjonalne):</B> numer rachunku bankowego i/lub numer telefonu do przelewu BLIK,
            jeśli podasz je przy swoim wydatku. Widzą je członkowie tej grupy, żeby mogli oddać Ci pieniądze.
            Serwis nie wykonuje płatności — przelew idzie bezpośrednio między bankami.
          </li>
          <li>
            <B>Znajomi i zaproszenia:</B> lista znajomych, zaproszenia do znajomych i grup. Zapraszając kogoś
            spoza serwisu, podajesz nam jego adres e-mail — wysyłamy na niego jedno zaproszenie.
          </li>
          <li>
            <B>Historia logowań:</B> przy rejestracji i każdej próbie logowania na Twoje konto zapisujemy datę
            i godzinę, adres IP, informację o przeglądarce i systemie (User-Agent) oraz wynik (udane, błędne
            hasło, odmowa).
          </li>
          <li>
            <B>Dane techniczne:</B> adres IP, data i godzina, adres strony i odpowiedź serwera — zapisywane
            w logach serwera w celach bezpieczeństwa.
          </li>
        </UL>
        <p>
          Podanie danych jest dobrowolne, ale bez nazwy i adresu e-mail nie da się założyć konta. Nie
          podejmujemy wobec Ciebie zautomatyzowanych decyzji i nie profilujemy Cię.
        </p>
      </Section>

      <Section title="3. Cele i podstawy prawne">
        <UL>
          <li>
            <B>Prowadzenie konta i świadczenie usługi</B> (rozliczenia, grupy, znajomi, e-maile z kodami
            weryfikacyjnymi i powiadomieniami) — art. 6 ust. 1 lit. b RODO (wykonanie umowy, czyli Regulaminu).
          </li>
          <li>
            <B>Wysłanie zaproszenia osobie spoza serwisu</B> — art. 6 ust. 1 lit. f RODO (prawnie uzasadniony
            interes zapraszającego i nasz: umożliwienie wspólnego rozliczenia). Jeśli nie zaakceptujesz
            zaproszenia, nie dostaniesz kolejnych wiadomości z tego powodu.
          </li>
          <li>
            <B>Bezpieczeństwo serwisu</B> (logi, historia logowań, ochrona kont przed przejęciem, wykrywanie
            nadużyć, blokowanie kont łamiących Regulamin) — art. 6 ust. 1 lit. f RODO.
          </li>
          <li>
            <B>Obsługa reklamacji i ewentualnych roszczeń</B> — art. 6 ust. 1 lit. f RODO.
          </li>
        </UL>
      </Section>

      <Section title="4. Kto widzi Twoje dane">
        <UL>
          <li>
            <B>Inni użytkownicy:</B> Twoją nazwę i adres e-mail widzą Twoi znajomi oraz członkowie grup, do
            których należysz. Członkowie grupy widzą też wydatki i salda w tej grupie.
          </li>
          <li>
            <B>Dostawca serwera</B> (hosting), na którym działa aplikacja i baza danych:{" "}
            <Val value={info.hostingProvider} env="LEGAL_HOSTING_PROVIDER" />.
          </li>
          <li>
            <B>Dostawca poczty</B>, przez którego wysyłamy e-maile:{" "}
            <Val value={info.emailProvider} env="LEGAL_EMAIL_PROVIDER" />.
          </li>
          {info.googleLogin && (
            <li>
              <B>Google Ireland Ltd.</B> — tylko gdy korzystasz z logowania przez Google, na zasadach{" "}
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--text-primary)] underline underline-offset-4"
              >
                polityki prywatności Google
              </a>
              .
            </li>
          )}
          <li>
            Organy państwowe (np. policja, prokuratura, sąd) — wyłącznie na ich żądanie złożone na podstawie
            przepisów prawa (art. 6 ust. 1 lit. c RODO).
          </li>
        </UL>
        <p>Nie sprzedajemy danych, nie wyświetlamy reklam i nie używamy narzędzi analitycznych.</p>
      </Section>

      {info.googleLogin && (
        <Section title="5. Przekazywanie danych poza EOG">
          <p>
            Przy logowaniu przez Google dane mogą trafić do Google LLC w USA. Odbywa się to na podstawie decyzji
            Komisji Europejskiej o adekwatności (EU-US Data Privacy Framework), w którym Google uczestniczy.
            Poza tym nie przekazujemy danych poza Europejski Obszar Gospodarczy.
          </p>
        </Section>
      )}

      <Section title={`${info.googleLogin ? 6 : 5}. Jak długo przechowujemy dane`}>
        <UL>
          <li>
            <B>Dane konta</B> — do czasu usunięcia konta. Konto usuniesz sam w Ustawieniach.
          </li>
          <li>
            <B>Po usunięciu konta</B> Twoja nazwa i e-mail są trwale zastępowane (anonimizacja), a powiązanie
            z Google, znajomości, zaproszenia oraz numery rachunku i telefonu podane przy wydatkach — usuwane. Wydatki w grupach, w których brałeś udział, zostają, bo
            są częścią rozliczenia innych osób, ale widnieją przy nich tylko jako „Usunięte konto”.
          </li>
          <li>
            <B>Kody weryfikacyjne</B> — do momentu użycia lub wygaśnięcia (minuty).
          </li>
          <li>
            <B>Zaproszenia</B> — do przyjęcia, odrzucenia lub usunięcia grupy.
          </li>
          <li>
            <B>Historia logowań</B> — 90 dni od zdarzenia, potem jest automatycznie usuwana. Dotyczy to także
            konta usuniętego w tym czasie — po to, by dało się wyjaśnić ewentualne nadużycia.
          </li>
          <li>
            <B>Logi serwera</B> — krótko; pliki logów mają stały limit rozmiaru i są automatycznie nadpisywane.
          </li>
          <li>
            <B>Kopie zapasowe bazy</B> — do 30 dni, potem są usuwane.
          </li>
        </UL>
      </Section>

      <Section title={`${info.googleLogin ? 7 : 6}. Twoje prawa`}>
        <p>Masz prawo do:</p>
        <UL>
          <li>dostępu do swoich danych i otrzymania ich kopii,</li>
          <li>sprostowania danych (nazwę, e-mail i hasło zmienisz sam w Ustawieniach),</li>
          <li>usunięcia danych („prawo do bycia zapomnianym”) — przycisk w Ustawieniach,</li>
          <li>ograniczenia przetwarzania,</li>
          <li>przenoszenia danych,</li>
          <li>sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie.</li>
        </UL>
        <p>
          Aby skorzystać z praw, napisz na <Contact info={info} />. Odpowiemy w ciągu miesiąca. Masz też prawo
          złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa, uodo.gov.pl).
        </p>
      </Section>

      <Section id="cookies" title={`${info.googleLogin ? 8 : 7}. Pliki cookie i pamięć przeglądarki`}>
        <p>
          Używamy <B>wyłącznie niezbędnych</B> mechanizmów przechowywania w przeglądarce — bez nich nie
          działałoby logowanie ani zapamiętanie języka. Zgodnie z art. 399 ustawy Prawo komunikacji
          elektronicznej takie mechanizmy nie wymagają zgody. Nie używamy cookies analitycznych, reklamowych ani
          śledzących. Czcionki są serwowane z naszego serwera, nie z Google Fonts.
        </p>
        <Table
          head={["Nazwa", "Rodzaj", "Cel", "Ważność"]}
          rows={[
            ["NEXT_LOCALE", "cookie", "Zapamiętuje wybrany język (PL/EN).", "do zamknięcia przeglądarki"],
            ["splitvex_access, splitvex_refresh", "localStorage", "Tokeny logowania — utrzymują Cię zalogowanym.", "do wylogowania (token odświeżania wygasa po 7 dniach)"],
            ["theme", "localStorage", "Wybrany motyw (jasny/ciemny).", "do wyczyszczenia danych przeglądarki"],
            ["splitvex_cookie_notice", "localStorage", "Zapamiętuje, że zamknąłeś tę informację.", "do wyczyszczenia danych przeglądarki"],
            ["splitvex_forced_change_email", "sessionStorage", "Przenosi adres e-mail do formularza zmiany hasła.", "do zamknięcia karty"],
          ]}
        />
        {info.googleLogin && (
          <p>
            Na stronach logowania i rejestracji ładowany jest przycisk Google (accounts.google.com). Google może
            wtedy używać własnych plików cookie na zasadach swojej polityki prywatności. Jeśli nie chcesz, zarejestruj
            się zwykłym formularzem.
          </p>
        )}
        <p>
          Możesz w każdej chwili usunąć te dane w ustawieniach przeglądarki — zostaniesz wtedy wylogowany.
        </p>
      </Section>

      <Section title={`${info.googleLogin ? 9 : 8}. Bezpieczeństwo`}>
        <p>
          Połączenie z serwisem jest szyfrowane (HTTPS). Hasła przechowujemy jako skróty Argon2. Zmiana adresu
          e-mail, hasła i usunięcie konta wymagają kodu wysłanego e-mailem. Po zmianie hasła wylogowujemy
          wszystkie inne sesje.
        </p>
      </Section>

      <Section title={`${info.googleLogin ? 10 : 9}. Zmiany polityki`}>
        <p>
          O istotnych zmianach tej polityki poinformujemy zarejestrowanych użytkowników e-mailem lub komunikatem
          w aplikacji. Aktualna wersja jest zawsze dostępna pod tym adresem.
        </p>
      </Section>
    </>
  );
}

/* ============================== EN ============================== */

export function PrivacyEn({ info }: { info: LegalInfo }) {
  return (
    <>
      <Section title="1. Who is the controller of your data">
        <p>
          The controller of personal data processed in SplitNoVEX ({info.siteUrl}) is <Controller info={info} />.
          Contact this address with any matter concerning your data.
        </p>
        <p>This document fulfils the information obligation under Articles 13 and 14 of the GDPR (Regulation (EU) 2016/679).</p>
      </Section>

      <Section title="2. What data we process">
        <UL>
          <li>
            <B>Account:</B> name (or nickname), e-mail address, password — stored only as a cryptographic hash
            (Argon2), never in plain text; preferred language, notification settings and the date and version of
            the accepted Terms.
          </li>
          {info.googleLogin && (
            <li>
              <B>Sign in with Google:</B> if you use it, Google sends us your e-mail address, name and a
              permanent Google account identifier. We never receive your password or any other data from your
              Google account.
            </li>
          )}
          <li>
            <B>Settlements:</B> groups with their names and descriptions, expenses (title, amount, date, who
            paid, split), payments and change requests sent to group admins.
          </li>
          <li>
            <B>Repayment details (optional):</B> a bank account number and/or a phone number for BLIK transfers,
            if you add them to your expense. Members of that group can see them so they can pay you back. The
            service does not process payments — transfers go directly between banks.
          </li>
          <li>
            <B>Friends and invitations:</B> your friends list and friend/group invitations. When you invite
            someone who is not a user, you give us their e-mail address — we send them a single invitation.
          </li>
          <li>
            <B>Sign-in history:</B> at registration and on every sign-in attempt to your account we record the date
            and time, IP address, browser and operating system information (User-Agent) and the result
            (successful, wrong password, denied).
          </li>
          <li>
            <B>Technical data:</B> IP address, date and time, requested page and server response — stored in
            server logs for security purposes.
          </li>
        </UL>
        <p>
          Providing data is voluntary, but an account cannot be created without a name and e-mail address. We do
          not make automated decisions about you and do not profile you.
        </p>
      </Section>

      <Section title="3. Purposes and legal bases">
        <UL>
          <li>
            <B>Running your account and providing the service</B> (settlements, groups, friends, verification
            codes and notification e-mails) — Art. 6(1)(b) GDPR (performance of a contract, i.e. the Terms).
          </li>
          <li>
            <B>Sending an invitation to a non-user</B> — Art. 6(1)(f) GDPR (legitimate interest of the inviter
            and ours: enabling shared settlements). If you don&apos;t accept, you won&apos;t receive further
            messages because of it.
          </li>
          <li>
            <B>Security</B> (logs, sign-in history, protecting accounts from takeover, abuse detection, blocking
            accounts that break the Terms) — Art. 6(1)(f) GDPR.
          </li>
          <li>
            <B>Handling complaints and possible claims</B> — Art. 6(1)(f) GDPR.
          </li>
        </UL>
      </Section>

      <Section title="4. Who can see your data">
        <UL>
          <li>
            <B>Other users:</B> your friends and members of your groups see your name and e-mail address. Group
            members also see expenses and balances within that group.
          </li>
          <li>
            <B>Hosting provider</B> running the application and database:{" "}
            <Val value={info.hostingProvider} env="LEGAL_HOSTING_PROVIDER" />.
          </li>
          <li>
            <B>E-mail provider</B> used to send messages: <Val value={info.emailProvider} env="LEGAL_EMAIL_PROVIDER" />.
          </li>
          {info.googleLogin && (
            <li>
              <B>Google Ireland Ltd.</B> — only when you sign in with Google, under the{" "}
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--text-primary)] underline underline-offset-4"
              >
                Google Privacy Policy
              </a>
              .
            </li>
          )}
          <li>
            Public authorities (e.g. police, prosecutors, courts) — only upon their request made under applicable
            law (Art. 6(1)(c) GDPR).
          </li>
        </UL>
        <p>We don&apos;t sell data, show ads or use analytics tools.</p>
      </Section>

      {info.googleLogin && (
        <Section title="5. Transfers outside the EEA">
          <p>
            When you sign in with Google, data may be transferred to Google LLC in the USA on the basis of the
            European Commission&apos;s adequacy decision (EU-US Data Privacy Framework), in which Google
            participates. Otherwise we do not transfer data outside the European Economic Area.
          </p>
        </Section>
      )}

      <Section title={`${info.googleLogin ? 6 : 5}. How long we keep data`}>
        <UL>
          <li>
            <B>Account data</B> — until you delete your account (you can do it yourself in Settings).
          </li>
          <li>
            <B>After deletion</B> your name and e-mail are permanently replaced (anonymised) and your Google link,
            friendships, invitations and account/phone numbers given on expenses are deleted. Expenses in groups you took part in remain, because they are
            part of other people&apos;s settlements, but are shown only as “Deleted account”.
          </li>
          <li>
            <B>Verification codes</B> — until used or expired (minutes).
          </li>
          <li>
            <B>Invitations</B> — until accepted, declined or the group is deleted.
          </li>
          <li>
            <B>Sign-in history</B> — 90 days from the event, then deleted automatically. This also applies to an
            account deleted in that period, so that possible abuse can be investigated.
          </li>
          <li>
            <B>Server logs</B> — briefly; log files have a fixed size limit and are overwritten automatically.
          </li>
          <li>
            <B>Database backups</B> — up to 30 days, then deleted.
          </li>
        </UL>
      </Section>

      <Section title={`${info.googleLogin ? 7 : 6}. Your rights`}>
        <p>You have the right to:</p>
        <UL>
          <li>access your data and receive a copy,</li>
          <li>rectification (you can change your name, e-mail and password yourself in Settings),</li>
          <li>erasure (“right to be forgotten”) — a button in Settings,</li>
          <li>restriction of processing,</li>
          <li>data portability,</li>
          <li>object to processing based on legitimate interest.</li>
        </UL>
        <p>
          To exercise your rights, write to <Contact info={info} />. We will reply within one month. You may also
          lodge a complaint with the supervisory authority — in Poland the President of the Personal Data
          Protection Office (UODO, ul. Stawki 2, 00-193 Warsaw, uodo.gov.pl).
        </p>
      </Section>

      <Section id="cookies" title={`${info.googleLogin ? 8 : 7}. Cookies and browser storage`}>
        <p>
          We use <B>only strictly necessary</B> browser storage — without it signing in and remembering your
          language would not work. Under the ePrivacy rules such storage does not require consent. We use no
          analytics, advertising or tracking cookies. Fonts are served from our own server, not Google Fonts.
        </p>
        <Table
          head={["Name", "Type", "Purpose", "Expiry"]}
          rows={[
            ["NEXT_LOCALE", "cookie", "Remembers your language (PL/EN).", "until the browser is closed"],
            ["splitvex_access, splitvex_refresh", "localStorage", "Sign-in tokens that keep you logged in.", "until logout (refresh token expires after 7 days)"],
            ["theme", "localStorage", "Selected theme (light/dark).", "until browser data is cleared"],
            ["splitvex_cookie_notice", "localStorage", "Remembers that you closed this notice.", "until browser data is cleared"],
            ["splitvex_forced_change_email", "sessionStorage", "Passes your e-mail to the password change form.", "until the tab is closed"],
          ]}
        />
        {info.googleLogin && (
          <p>
            The sign-in and sign-up pages load the Google button (accounts.google.com). Google may then use its own
            cookies under its privacy policy. If you prefer not to, register with the regular form.
          </p>
        )}
        <p>You can delete this data at any time in your browser settings — you will be signed out.</p>
      </Section>

      <Section title={`${info.googleLogin ? 9 : 8}. Security`}>
        <p>
          The connection is encrypted (HTTPS). Passwords are stored as Argon2 hashes. Changing your e-mail or
          password and deleting your account require a code sent by e-mail. After a password change all other
          sessions are signed out.
        </p>
      </Section>

      <Section title={`${info.googleLogin ? 10 : 9}. Changes to this policy`}>
        <p>
          We will inform registered users of material changes by e-mail or in-app notice. The current version is
          always available at this address.
        </p>
      </Section>
    </>
  );
}
