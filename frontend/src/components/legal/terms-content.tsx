import { B, Mail, OL, Section, Val } from "@/components/legal/legal-shell";
import type { LegalInfo } from "@/lib/legal";

/*
 * Regulamin świadczenia usług drogą elektroniczną (art. 8 ustawy z 18.07.2002
 * o świadczeniu usług drogą elektroniczną). Usługa jest bezpłatna.
 */

function Contact({ info }: { info: LegalInfo }) {
  return info.contactEmail ? <Mail to={info.contactEmail} /> : <Val value="" env="LEGAL_CONTACT_EMAIL" />;
}

/* ============================== PL ============================== */

export function TermsPl({ info }: { info: LegalInfo }) {
  return (
    <>
      <Section title="§1. Postanowienia ogólne">
        <OL>
          <li>
            Regulamin określa zasady korzystania z serwisu SplitNoVEX dostępnego pod adresem {info.siteUrl}{" "}
            („Serwis”).
          </li>
          <li>
            Usługodawcą jest <B><Val value={info.controllerName} env="LEGAL_CONTROLLER_NAME" /></B>
            {info.controllerAddress && <>, {info.controllerAddress}</>}, kontakt: <Contact info={info} />.
          </li>
          <li>
            Regulamin jest regulaminem, o którym mowa w art. 8 ustawy o świadczeniu usług drogą elektroniczną.
            Zasady przetwarzania danych osobowych opisuje Polityka prywatności.
          </li>
        </OL>
      </Section>

      <Section title="§2. Usługi">
        <OL>
          <li>
            Serwis pozwala prowadzić wspólne rozliczenia: tworzyć grupy, dodawać wydatki i ich podział, zapisywać
            spłaty, zapraszać znajomych oraz otrzymywać powiadomienia e-mail.
          </li>
          <li>Korzystanie z Serwisu jest <B>bezpłatne</B>.</li>
          <li>
            Serwis służy wyłącznie do <B>ewidencji</B> rozliczeń. Nie pośredniczy w płatnościach, nie przechowuje
            pieniędzy i nie jest usługą płatniczą. Rozliczenia między użytkownikami odbywają się poza Serwisem.
          </li>
        </OL>
      </Section>

      <Section title="§3. Wymagania techniczne">
        <p>
          Do korzystania z Serwisu potrzebne są: urządzenie z dostępem do internetu, aktualna przeglądarka
          (Chrome, Firefox, Safari, Edge) z włączoną obsługą JavaScript i pamięci lokalnej oraz aktywny adres
          e-mail.
        </p>
      </Section>

      <Section title="§4. Konto">
        <OL>
          <li>
            Umowa o świadczenie usług zostaje zawarta z chwilą założenia konta (formularzem albo przez Google) i
            potwierdzenia adresu e-mail. Zawierana jest na czas nieokreślony.
          </li>
          <li>Konto może założyć osoba, która ukończyła 16 lat.</li>
          <li>
            Użytkownik podaje prawdziwy adres e-mail, do którego ma dostęp, i nie udostępnia hasła innym osobom.
          </li>
          <li>Jedna osoba nie powinna podszywać się pod inną ani zakładać kont w jej imieniu.</li>
        </OL>
      </Section>

      <Section title="§5. Zasady korzystania">
        <p>Zabronione jest w szczególności:</p>
        <OL>
          <li>dostarczanie treści o charakterze bezprawnym, obraźliwym lub naruszającym prawa innych osób,</li>
          <li>wysyłanie zaproszeń do osób, które sobie tego nie życzą, lub masowe wysyłanie zaproszeń (spam),</li>
          <li>
            próby uzyskania nieuprawnionego dostępu do Serwisu lub cudzych kont, zakłócanie działania Serwisu,
            automatyczne pobieranie danych,
          </li>
          <li>wykorzystywanie Serwisu do działań niezgodnych z prawem.</li>
        </OL>
      </Section>

      <Section title="§6. Odpowiedzialność">
        <OL>
          <li>
            Dane w grupach (wydatki, kwoty, podziały) wprowadzają użytkownicy i to oni odpowiadają za ich
            poprawność. Usługodawca nie jest stroną rozliczeń między użytkownikami.
          </li>
          <li>
            Usługodawca dokłada starań, by Serwis działał nieprzerwanie i bezbłędnie, ale może czasowo przerwać
            jego działanie z powodu prac technicznych lub awarii.
          </li>
          <li>
            Ograniczenia odpowiedzialności obowiązują w granicach dopuszczalnych przez prawo i nie wyłączają ani nie
            ograniczają uprawnień konsumenta wynikających z bezwzględnie obowiązujących przepisów.
          </li>
        </OL>
      </Section>

      <Section title="§7. Rozwiązanie umowy">
        <OL>
          <li>
            Użytkownik może w każdej chwili, bez podania przyczyny, rozwiązać umowę, usuwając konto w Ustawieniach.
            Wcześniej musi rozliczyć salda w swoich grupach.
          </li>
          <li>
            Usługodawca może zablokować konto lub rozwiązać umowę, jeśli użytkownik rażąco narusza Regulamin, po
            uprzednim wezwaniu do zaprzestania naruszeń (o ile wezwanie jest możliwe i celowe).
          </li>
          <li>
            Usługodawca może zakończyć świadczenie usług w całości, informując użytkowników e-mailem z co najmniej
            30-dniowym wyprzedzeniem.
          </li>
        </OL>
      </Section>

      <Section title="§8. Reklamacje">
        <OL>
          <li>
            Reklamacje dotyczące działania Serwisu można zgłaszać na adres <Contact info={info} />. Warto opisać
            problem i podać adres e-mail konta.
          </li>
          <li>Usługodawca odpowiada na reklamację w ciągu 14 dni od jej otrzymania.</li>
          <li>
            Konsument może skorzystać z pozasądowych sposobów rozpatrywania sporów, np. pomocy miejskiego lub
            powiatowego rzecznika konsumentów.
          </li>
        </OL>
      </Section>

      <Section title="§9. Zmiany Regulaminu i postanowienia końcowe">
        <OL>
          <li>
            Usługodawca może zmienić Regulamin z ważnych przyczyn (np. zmiana przepisów, nowe funkcje). O zmianach
            informuje zarejestrowanych użytkowników e-mailem co najmniej 14 dni przed ich wejściem w życie.
            Użytkownik, który nie akceptuje zmian, może usunąć konto.
          </li>
          <li>W sprawach nieuregulowanych stosuje się prawo polskie.</li>
          <li>Regulamin obowiązuje od dnia publikacji wskazanego na górze strony.</li>
        </OL>
      </Section>
    </>
  );
}

/* ============================== EN ============================== */

export function TermsEn({ info }: { info: LegalInfo }) {
  return (
    <>
      <p className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-secondary)]">
        This is a translation provided for convenience. In case of any discrepancy, the Polish version prevails.
      </p>

      <Section title="§1. General provisions">
        <OL>
          <li>These Terms set out the rules for using SplitNoVEX available at {info.siteUrl} (the “Service”).</li>
          <li>
            The Service is provided by <B><Val value={info.controllerName} env="LEGAL_CONTROLLER_NAME" /></B>
            {info.controllerAddress && <>, {info.controllerAddress}</>}, contact: <Contact info={info} />.
          </li>
          <li>
            These are the terms referred to in Art. 8 of the Polish Act on Providing Services by Electronic Means.
            The processing of personal data is described in the Privacy Policy.
          </li>
        </OL>
      </Section>

      <Section title="§2. Services">
        <OL>
          <li>
            The Service lets you keep shared settlements: create groups, add expenses and their split, record
            payments, invite friends and receive e-mail notifications.
          </li>
          <li>The Service is <B>free of charge</B>.</li>
          <li>
            The Service is only a <B>record</B> of settlements. It does not process payments, hold money or act as
            a payment service. Settlements between users take place outside the Service.
          </li>
        </OL>
      </Section>

      <Section title="§3. Technical requirements">
        <p>
          You need an internet-connected device, an up-to-date browser (Chrome, Firefox, Safari, Edge) with
          JavaScript and local storage enabled, and an active e-mail address.
        </p>
      </Section>

      <Section title="§4. Account">
        <OL>
          <li>
            The contract is concluded when you create an account (via the form or Google) and confirm your e-mail
            address. It is concluded for an indefinite period.
          </li>
          <li>You must be at least 16 years old to create an account.</li>
          <li>You must provide a real e-mail address you have access to and keep your password confidential.</li>
          <li>You may not impersonate another person or create accounts on their behalf.</li>
        </OL>
      </Section>

      <Section title="§5. Acceptable use">
        <p>In particular, you may not:</p>
        <OL>
          <li>provide unlawful or offensive content or content that infringes the rights of others,</li>
          <li>send invitations to people who do not want them or send invitations in bulk (spam),</li>
          <li>
            attempt unauthorised access to the Service or other accounts, disrupt the Service or scrape data
            automatically,
          </li>
          <li>use the Service for unlawful purposes.</li>
        </OL>
      </Section>

      <Section title="§6. Liability">
        <OL>
          <li>
            Group data (expenses, amounts, splits) is entered by users, who are responsible for its accuracy. The
            provider is not a party to settlements between users.
          </li>
          <li>
            The provider makes every effort to keep the Service available and error-free but may temporarily
            suspend it for maintenance or due to failures.
          </li>
          <li>
            Limitations of liability apply to the extent permitted by law and do not exclude or limit consumer
            rights under mandatory provisions.
          </li>
        </OL>
      </Section>

      <Section title="§7. Termination">
        <OL>
          <li>
            You may terminate the contract at any time without giving a reason by deleting your account in
            Settings. Balances in your groups must be settled first.
          </li>
          <li>
            The provider may block an account or terminate the contract if the user seriously breaches these Terms,
            after first asking them to stop (where possible and reasonable).
          </li>
          <li>
            The provider may discontinue the Service entirely by notifying users by e-mail at least 30 days in
            advance.
          </li>
        </OL>
      </Section>

      <Section title="§8. Complaints">
        <OL>
          <li>
            Complaints about the Service can be sent to <Contact info={info} />. Please describe the problem and
            give the e-mail address of your account.
          </li>
          <li>The provider responds to complaints within 14 days of receipt.</li>
          <li>Consumers may use out-of-court dispute resolution, e.g. local consumer ombudsmen.</li>
        </OL>
      </Section>

      <Section title="§9. Changes and final provisions">
        <OL>
          <li>
            The provider may change these Terms for valid reasons (e.g. changes in law, new features). Registered
            users are notified by e-mail at least 14 days before changes take effect. Users who do not accept the
            changes may delete their account.
          </li>
          <li>Polish law applies to matters not regulated herein.</li>
          <li>These Terms apply from the date shown at the top of the page.</li>
        </OL>
      </Section>
    </>
  );
}
