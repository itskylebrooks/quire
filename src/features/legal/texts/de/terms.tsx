import Link from 'next/link';

import { Fill, Governs, Part } from '../../legal-page';
import { OPERATOR } from '../../operator';

/** Die Nutzungsbedingungen: ein Entwurf in einfachen Worten, bis er geprüft ist (features/legal/operator.ts). */
export function Terms() {
  return (
    <>
      <Part title="Wer wir sind">
        <p>
          Quire (quire.blog) wird betrieben von{' '}
          <Fill value={OPERATOR.name} missing="Name des Betreibers" />,{' '}
          <Fill value={OPERATOR.address} missing="Postanschrift" />. Diese Bedingungen sind die
          Vereinbarung zwischen dir und uns, wenn du Quire nutzt, mit oder ohne Konto. Du
          akzeptierst sie, wenn du dein Blog einrichtest, und jedes Mal, wenn wir dich bitten, eine
          neue Fassung zu akzeptieren. <Governs locale="de" />
        </p>
      </Part>

      <Part title="Dein Konto">
        <ul>
          <li>
            Du musst mindestens {OPERATOR.minimumAge} Jahre alt sein, um ein Konto zu haben. Beim
            Einrichten deines Blogs bestätigst du dein Alter und akzeptierst diese Bedingungen und
            die <Link href="/rules">Inhaltsregeln</Link>; dein Konto hält fest, welche Fassung du
            wann akzeptiert hast.
          </li>
          <li>
            Ein Konto gehört einer Person. Schütze den Zugang zu deiner E-Mail-Adresse: Zum Anmelden
            wird ein Code dorthin geschickt. Meldest du dich mit Google oder Apple an, gelten für
            diese Anmeldung deren Bedingungen.
          </li>
          <li>
            Dein Handle ist deine Adresse auf Quire. Handles, die sich als jemand anderes ausgeben
            oder reserviert sind, können abgelehnt oder zurückgenommen werden.
          </li>
          <li>
            Neue Konten folgen @quire, Quires eigenem Blog, in dem wir über Neuerungen schreiben.
            Diese Beiträge erscheinen in deinem Feed, nie per E-Mail, und du kannst jederzeit
            entfolgen.
          </li>
          <li>
            Du kannst alles, was du auf Quire veröffentlicht hast, jederzeit in den Einstellungen
            herunterladen und dein Konto löschen.
          </li>
        </ul>
      </Part>

      <Part title="Deine Texte">
        <p>
          Was du schreibst und welche Fotos du hochlädst, bleibt deins. Damit Quire funktioniert,
          erlaubst du uns, sie zu speichern, den Leuten zu zeigen, die du ausgewählt hast (allen,
          oder deinen Freunden bei Beiträgen und Rubriken nur für Freunde), und sie so zu
          verbreiten, wie Quire arbeitet: Feeds, Suche, RSS, E-Mails an deine Follower und
          Linkvorschauen. Diese Erlaubnis endet, wenn du einen Beitrag oder dein Konto löschst,
          außer für bereits verschickte Kopien (zum Beispiel E-Mails) und für Kommentare, auf die
          andere geantwortet haben; die bleiben, ohne Text, unter &bdquo;Gelöschtes Konto&ldquo;.
        </p>
        <p>
          Veröffentliche nur, wozu du berechtigt bist. Du bist für das verantwortlich, was du
          veröffentlichst, und musst die <Link href="/rules">Inhaltsregeln</Link> einhalten. Ein
          Beitrag kann einen Player eines anderen Dienstes enthalten (YouTube, Vimeo, X, Telegram,
          Spotify); Leser laden ihn nur, wenn sie es wollen, und für ihn gelten die Bedingungen
          dieses Dienstes.
        </p>
      </Part>

      <Part title="Moderation">
        <p>
          Jede und jeder kann einen Beitrag, einen Kommentar oder ein Konto melden, auch als
          rechtswidrigen Inhalt. Die Moderation kann Beiträge verbergen, Kommentare entfernen oder
          Konten sperren, die gegen die Regeln oder das Gesetz verstoßen. Jede solche Entscheidung
          nennt die Regel, auf der sie beruht, und einen Grund, und du erhältst in der App eine
          Mitteilung mit beidem, sobald sie getroffen ist. Was mehrere Leser melden, kann
          automatisch verborgen werden, bis die Moderation es prüft; das ist vorläufig, und du
          erfährst davon. Wer etwas gemeldet hat, erfährt, was entschieden wurde.
        </p>
        <p>
          Hältst du eine Entscheidung für falsch, schreib an{' '}
          <a href={`mailto:${OPERATOR.contact}`}>{OPERATOR.contact}</a>: Ein Mensch, kein Programm,
          sieht sie sich noch einmal an und antwortet dir. Der Weg zu einem Gericht bleibt dir
          offen. Ein Konto, das schwer oder wiederholt gegen diese Bedingungen verstößt, können wir
          schließen.
        </p>
      </Part>

      <Part title="E-Mails">
        <p>
          Quire schreibt nur Leuten mit Konto, so wie es ihre Einstellungen sagen (E-Mails zu neuen
          Beiträgen und zu Antworten sind bei einem neuen Konto an, und beides lässt sich
          abschalten). Jede E-Mail von Quire sagt, warum sie kommt, und lässt sich mit einem Klick
          abbestellen. Nutze Quire nicht, um jemandem Nachrichten zu schicken, die er nicht wollte.
        </p>
      </Part>

      <Part title="Was Quire verspricht, und was nicht">
        <p>
          Quire ist kostenlos und wird so bereitgestellt, wie es ist. Wir arbeiten daran, dass es
          läuft und deine Texte sicher sind, mit täglichen Sicherungen, können aber nicht
          versprechen, dass es immer verfügbar oder fehlerfrei ist. Soweit das Gesetz es zulässt,
          haften wir nicht für mittelbare Schäden oder für Schäden durch Umstände außerhalb unserer
          Kontrolle. Nichts hier beschränkt deine gesetzlichen Rechte als Verbraucher oder unsere
          Haftung für Vorsatz, grobe Fahrlässigkeit oder Schäden an Leben, Körper oder Gesundheit.
        </p>
      </Part>

      <Part title="Änderungen">
        <p>
          Wir können diese Bedingungen ändern. Bei Änderungen, die ins Gewicht fallen, sagen wir
          Kontoinhabern mindestens 30 Tage vorher Bescheid, in der App oder per E-Mail, und bitten
          dich, die neue Fassung in der App zu akzeptieren, bevor sie für dich gilt. Dein Konto hält
          fest, welche Fassung du wann akzeptiert hast. Willst du die neuen Bedingungen nicht
          akzeptieren, kannst du dein Konto jederzeit löschen und deine Texte mitnehmen.
        </p>
      </Part>

      <Part title="Recht und Kontakt">
        <p>
          Für diese Bedingungen gilt{' '}
          <Fill
            value={OPERATOR.governingLaw?.de ?? null}
            missing="anwendbares Recht, z. B. das Recht der Bundesrepublik Deutschland"
          />
          . Bist du Verbraucher, schützt dich daneben das zwingende Recht des Landes, in dem du
          wohnst. Fragen: <a href={`mailto:${OPERATOR.contact}`}>{OPERATOR.contact}</a>.
        </p>
      </Part>
    </>
  );
}
