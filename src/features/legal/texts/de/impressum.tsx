import Link from 'next/link';

import { Part } from '../../legal-page';
import { OPERATOR } from '../../operator';

/**
 * Wer Quire betreibt, wie es das deutsche Recht von einer aus Deutschland betriebenen Seite
 * verlangt (§ 5 DDG, § 18 Abs. 2 MStV für Quires eigene Beiträge), und die Kontaktstellen, die
 * der Digital Services Act von einem Hostingdienst verlangt (Art. 11 und 12). Die Angaben kommen
 * aus OPERATOR; eine, die null ist, wird weggelassen.
 */
export function Impressum() {
  const name = (
    <>
      {OPERATOR.name}
      {OPERATOR.alias && OPERATOR.alias !== OPERATOR.name && <> (bekannt als {OPERATOR.alias})</>}
    </>
  );
  const address = OPERATOR.address;
  const email = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
  return (
    <>
      <Part title="Angaben gemäß § 5 DDG">
        <p>
          {name}
          {address && (
            <>
              <br />
              {address}
            </>
          )}
        </p>
      </Part>

      <Part title="Kontakt">
        <p>
          E-Mail: {email}
          <br />
          Oder über das <Link href={OPERATOR.contactForm}>Kontaktformular</Link>; es erreicht
          dasselbe Postfach.
        </p>
      </Part>

      <Part title="Verantwortlich für Inhalte nach § 18 Abs. 2 MStV">
        <p>
          {name}
          {address && <>, {address}</>}
        </p>
      </Part>

      <Part title="Kontaktstellen nach dem Digital Services Act">
        <p>
          Für die Behörden der Mitgliedstaaten, die Europäische Kommission und das Europäische
          Gremium für digitale Dienste (Art. 11 DSA):{' '}
          <a href={`mailto:${OPERATOR.dsa.authorities}`}>{OPERATOR.dsa.authorities}</a>.
        </p>
        <p>
          Für Nutzerinnen und Nutzer von Quire (Art. 12 DSA):{' '}
          <a href={`mailto:${OPERATOR.dsa.users}`}>{OPERATOR.dsa.users}</a>. Du kannst auf Deutsch
          und Englisch schreiben.
        </p>
      </Part>

      <Part title="Beiträge auf Quire">
        <p>
          Beiträge, Fotos und Kommentare auf Quire schreiben die Leute, die sie veröffentlichen, und
          sie sind dafür verantwortlich. Um etwas zu melden, das gegen das Gesetz oder die{' '}
          <Link href="/rules">Inhaltsregeln</Link> verstößt, nutze Melden beim Beitrag oder schreib
          an <a href={`mailto:${OPERATOR.abuse}`}>{OPERATOR.abuse}</a>.
        </p>
      </Part>
    </>
  );
}
