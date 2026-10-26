import { Fill, Part } from '../../legal-page';
import { OPERATOR } from '../../operator';

/**
 * Die Datenschutzerklärung: was Quire speichert, wie lange, wer es für uns verarbeitet und welche
 * Rechte Leser haben. Jede Aussage hier entspricht dem Code (Aufbewahrung in der Datenbank,
 * Cookies in der Middleware); beides muss zusammenpassen.
 */
export function Privacy() {
  const { processors, storage } = OPERATOR;
  return (
    <>
      <Part title="Kurz gesagt">
        <ul>
          <li>
            Keine Werbung, keine Tracker, keine Analyse-Cookies, nichts wird für Marketing verkauft
            oder weitergegeben.
          </li>
          <li>
            Quire speichert, was es für dein Konto und dein Blog braucht, und sagt unten, wie lange.
          </li>
          <li>Player anderer Seiten laden erst, wenn du sie antippst.</li>
          <li>
            Du kannst in den Einstellungen jederzeit alles herunterladen oder dein Konto löschen.
          </li>
        </ul>
      </Part>

      <Part title="Wer verantwortlich ist">
        <p>
          <Fill value={OPERATOR.name} missing="Name des Betreibers" />,{' '}
          <Fill value={OPERATOR.address} missing="Postanschrift" />, ist für deine Daten auf Quire
          verantwortlich. Mit jeder Frage oder Anfrage zu deinen Daten schreib an{' '}
          <a href={`mailto:${OPERATOR.privacy}`}>{OPERATOR.privacy}</a>.
        </p>
      </Part>

      <Part title="Was Quire speichert">
        <ul>
          <li>
            <strong>Dein Konto:</strong> deine E-Mail-Adresse (für Anmeldecodes), wann du bestätigt
            hast, dass du mindestens {OPERATOR.minimumAge} bist, welche Fassung der
            Nutzungsbedingungen du wann akzeptiert hast, und bei Anmeldung mit Google oder Apple die
            Konto-ID, die sie uns geben.
          </li>
          <li>
            <strong>Dein Profil und Blog:</strong> Handle, Name, Beschreibung, Foto, Website,
            Rubriken, Links und Einstellungen sowie die Sprache, in der du Quire nutzt.
          </li>
          <li>
            <strong>Was du schreibst und tust:</strong> Beiträge und Entwürfe, Fotos, Kommentare,
            Reaktionen, Empfehlungen, Follows, Freunde und Freundschaftsanfragen, Blockierungen,
            Später lesen, gefolgte Themen und Meldungen, die du abschickst.
          </li>
          <li>
            <strong>Benachrichtigungen:</strong> 30 Tage; Mitteilungen der Moderation zu deinen
            eigenen Inhalten ein Jahr.
          </li>
          <li>
            <strong>Browser-Benachrichtigungen:</strong> für jedes Gerät, auf dem du sie
            einschaltest, die Adresse, die uns dein Browser dafür gibt, und den Namen des Browsers.
          </li>
          <li>
            <strong>Aufrufe:</strong> einer pro Leser, Beitrag und Tag, für die Statistik der
            Schreibenden und die sortierten Feeds. Angemeldet sagt der Eintrag 90 Tage lang, dass du
            es warst (damit der Feed Gelesenes zurückstufen kann); danach wird er von dir gelöst und
            nur noch als Zahl aufbewahrt, höchstens ein Jahr. Abgemeldet ist er von Anfang an ein
            Hashwert mit Schlüssel, nie die Netzwerkadresse selbst. Schreibende sehen nur Zahlen.
          </li>
          <li>
            <strong>Feedback, das du schickst</strong> (aus dem Kontomenü): deine Worte, ein
            Screenshot, falls du einen anlegst, die Seite, auf der du warst, deine Konto-ID und
            Sprache, damit wir nachfragen können. Unser Fehlerdienst behält es höchstens 90 Tage.
          </li>
          <li>
            <strong>Nachrichten über das Kontaktformular:</strong> Dein Name, deine E-Mail-Adresse
            und deine Nachricht gehen als E-Mail an uns und werden aus unserem Postfach beantwortet;
            Quire selbst behält nichts davon.
          </li>
          <li>
            <strong>Moderation:</strong> Meldungen (mit deiner Begründung und, bei rechtswidrigen
            Inhalten, deiner Erklärung, dass sie in gutem Glauben erfolgt) und was die Moderation
            daraufhin getan hat, mit Regel und Grund. Aufbewahrt, um Einsprüche und wiederholten
            Missbrauch zu bearbeiten, und weil das Gesetz eine Aufzeichnung solcher Entscheidungen
            verlangt.
          </li>
        </ul>
      </Part>

      <Part title="Was Quire nicht tut">
        <ul>
          <li>
            Keine Werbung, keine Werbetracker, kein Verkauf und keine Weitergabe von Daten für
            Marketing.
          </li>
          <li>Keine Analyse-Cookies; die Statistik stammt aus den oben beschriebenen Aufrufen.</li>
          <li>
            Fotos werden vor dem Hochladen in deinem Browser neu gezeichnet, was Kameradaten wie den
            Aufnahmeort entfernt.
          </li>
          <li>
            Kein Programm entscheidet allein über dich: Ein Mensch entscheidet, was die Moderation
            tut. Was mehrere Leser melden, kann automatisch verborgen werden, bis ein Mensch es
            prüft; du erfährst, wenn das passiert.
          </li>
        </ul>
      </Part>

      <Part title="Cookies und lokaler Speicher">
        <p>Nur, was Quire zum Funktionieren braucht, darum kein Einwilligungsbanner:</p>
        <ul>
          <li>die Anmeldesitzung (Supabase), damit du angemeldet bleibst;</li>
          <li>
            <code>quire-locale</code> und <code>theme</code>, deine Sprache und Hell oder Dunkel;
          </li>
          <li>
            <code>quire-tz</code>, deine Zeitzone, wie dein Browser sie meldet, damit Daten und
            Uhrzeiten in deiner erscheinen;
          </li>
          <li>
            <code>quire-handle</code>, das sich merkt, dass dein Konto fertig eingerichtet ist;
          </li>
          <li>
            <code>quire-invite</code>, über wessen Einladungslink du gekommen bist, bis dein Konto
            eingerichtet ist (höchstens eine Woche), damit Quire die Person um Freundschaft bitten
            kann;
          </li>
          <li>
            im Speicher des Browsers selbst, welche Editor-Bausteine du am meisten nutzt, damit sie
            zuerst erscheinen.
          </li>
        </ul>
        <p>
          Die Bot-Prüfung (Cloudflare Turnstile) auf der Anmeldeseite, wo sie erscheint, betrachtet,
          wie die Seite geladen und benutzt wurde, um Menschen von Skripten zu unterscheiden, ohne
          Cookies zum Tracking.
        </p>
      </Part>

      <Part title="Player anderer Seiten">
        <p>
          Ein Beitrag kann ein Video, einen Tweet, einen Kanalbeitrag oder einen Titel von YouTube,
          Vimeo, X, Telegram oder Spotify enthalten. Quire zeigt einen Platzhalter mit dem Namen des
          Anbieters; nichts wird an ihn geschickt, bis du ihn antippst. Dann lädt dein Browser den
          Player direkt von dort, sodass der Anbieter deine Netzwerkadresse erfährt und eigene
          Cookies setzen kann, nach seiner eigenen Datenschutzerklärung.
        </p>
      </Part>

      <Part title="Wer es für uns verarbeitet">
        <ul>
          <li>{processors.host}</li>
          <li>{processors.database}</li>
          <li>
            <Fill
              value={processors.email}
              missing="E-Mail-Anbieter, z. B. Resend (Versand von E-Mails)"
            />
          </li>
          <li>
            <Fill
              value={processors.backup}
              missing="Speicher für die Foto-Sicherung, z. B. Cloudflare, Inc. (nächtliche Kopie der Fotos)"
            />
          </li>
          <li>{processors.botCheck}</li>
          <li>{processors.errors}</li>
          <li>
            Der Push-Dienst deines Browsers (Apple, Google oder Mozilla) stellt
            Browser-Benachrichtigungen zu; ihr Inhalt ist verschlüsselt, sodass nur dein Gerät ihn
            lesen kann.
          </li>
        </ul>
        <p>
          Jeder arbeitet unter einem Vertrag, der ihn auf seine Dienstleistung beschränkt.{' '}
          {processors.signIn} arbeiten nicht für uns: Die Anmeldung über sie ist ihr eigener Dienst
          nach ihren eigenen Datenschutzerklärungen.
        </p>
        <p>
          Deine Daten werden gespeichert in{' '}
          <Fill value={storage.region} missing="Speicherort, z. B. der EU (Frankfurt)" />.{' '}
          <Fill
            value={storage.transfers}
            missing="wie Übermittlungen außerhalb der EU abgesichert sind, z. B. EU-US Data Privacy Framework und Standardvertragsklauseln"
          />
        </p>
      </Part>

      <Part title="Wozu, und auf welcher Grundlage">
        <p>
          Um Quire so bereitzustellen, wie du es verlangt hast (dein Konto, dein Blog, was du
          erhalten möchtest): der Vertrag zwischen uns (Art. 6 Abs. 1 lit. b DSGVO). Um es sicher zu
          halten (Moderation, Ratenbegrenzung, die Bot-Prüfung, Fehlerberichte ohne personenbezogene
          Daten, die Aufrufzahlen für die sortierten Feeds): unser berechtigtes Interesse an einem
          Dienst ohne Missbrauch, der gutes Schreiben sichtbar macht (Art. 6 Abs. 1 lit. f). Um
          Moderationsentscheidungen festzuhalten und Meldenden zu antworten: eine rechtliche
          Verpflichtung nach dem Digital Services Act (Art. 6 Abs. 1 lit. c). Zwei Arten von E-Mails
          sind an, wenn du beitrittst: neue Beiträge von Blogs, denen du folgst, und eine tägliche
          E-Mail zu Antworten, die du noch nicht gelesen hast. Zusammenfassungen bleiben aus, bis du
          sie einschaltest. Ändere alles unter Einstellungen → Benachrichtigungen; jede E-Mail lässt
          sich auch mit einem Klick abbestellen.
        </p>
      </Part>

      <Part title="Deine Rechte">
        <ul>
          <li>Lade alle deine Daten als JSON herunter, unter Einstellungen → Konto.</li>
          <li>
            Lösche dort auch dein Konto; es ist sofort weg, außer Kommentaren, auf die andere
            geantwortet haben (sie bleiben ohne Text unter &bdquo;Gelöschtes Konto&ldquo;), und
            Sicherungen: Die der Datenbank laufen innerhalb von 7 Tagen aus, die Kopie der Fotos
            behält gelöschte 30 Tage, dann sind sie weg.
          </li>
          <li>Berichtige dein Profil und deine Einstellungen jederzeit.</li>
          <li>
            Frag uns, widersprich oder lass die Nutzung deiner Daten einschränken:{' '}
            <a href={`mailto:${OPERATOR.privacy}`}>{OPERATOR.privacy}</a>.
          </li>
          <li>
            Beschwer dich bei einer Datenschutzaufsichtsbehörde: der an deinem Wohnort oder unserer,{' '}
            {OPERATOR.authority ? (
              <a href={OPERATOR.authority.url}>{OPERATOR.authority.name}</a>
            ) : (
              <Fill value={null} missing="die Aufsichtsbehörde des Betreibers, mit Link" />
            )}
            .
          </li>
        </ul>
      </Part>
    </>
  );
}
