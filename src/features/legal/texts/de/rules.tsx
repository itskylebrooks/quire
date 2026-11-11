import { Part } from '../../legal-page';
import { OPERATOR } from '../../operator';

/**
 * Die Inhaltsregeln: was nicht veröffentlicht werden darf, in denselben Begriffen wie die
 * Meldegründe (Spam, Belästigung, Hass, sexuelle Inhalte, Gewalt, Identitätsmissbrauch,
 * rechtswidrige Inhalte), und was die Moderation dagegen tut.
 */
export function Rules() {
  return (
    <>
      <p className="mt-8">
        Quire ist ein ruhiger Ort zum Schreiben und Gelesenwerden. Diese Regeln gelten für alles
        darauf: Beiträge, Fotos, Kommentare, Profile und Handles, öffentlich oder nur für Freunde.
      </p>

      <Part title="Nicht erlaubt">
        <ul>
          <li>
            <strong>Spam und Betrug:</strong> massenhaft oder automatisch veröffentlichte Inhalte,
            irreführende Links, falsche Angebote, Maschen, um an Geld oder Passwörter zu kommen.
          </li>
          <li>
            <strong>Belästigung und Mobbing:</strong> eine Person mit Beleidigungen, Drohungen,
            unerwünschtem Kontakt oder durch Veröffentlichen privater Daten (Doxxing) ins Visier
            nehmen.
          </li>
          <li>
            <strong>Hassrede:</strong> Menschen wegen ihrer Herkunft, Ethnie, Nationalität,
            Religion, ihres Geschlechts, ihrer Geschlechtsidentität, sexuellen Orientierung,
            Behinderung oder Krankheit angreifen.
          </li>
          <li>
            <strong>Sexuelle Inhalte:</strong> Pornografie und sexuell explizite Bilder. Niemals
            sexuelle Inhalte mit Minderjährigen; wir melden sie den Behörden.
          </li>
          <li>
            <strong>Gewalt und Drohungen:</strong> jemandem drohen, zu Gewalt oder Selbstverletzung
            ermutigen, Anschläge verherrlichen.
          </li>
          <li>
            <strong>Sich als jemand anderes ausgeben:</strong> als andere Person oder Organisation
            auftreten, oder ein Handle oder Name, der täuschen soll.
          </li>
          <li>
            <strong>Rechtswidrige Inhalte:</strong> alles, was das Gesetz verbietet, darunter
            Inhalte, die Urheberrechte oder andere Rechte anderer verletzen.
          </li>
        </ul>
      </Part>

      <Part title="Erlaubt, mit Sorgfalt">
        <p>
          Über schwere Themen zu schreiben (Krieg, Verbrechen, Krankheit, Sex, Trauer) ist
          willkommen, wenn es informieren, erinnern oder verstehen soll, nicht angreifen,
          schockieren oder verkaufen. Kritik an Ideen, Werken und Personen des öffentlichen Lebens
          ist in Ordnung; Privatpersonen nachzustellen nicht.
        </p>
      </Part>

      <Part title="Was passiert">
        <ul>
          <li>
            Jede und jeder kann einen Beitrag, einen Kommentar oder ein Konto über sein Menü melden
            und dabei eine der Regeln oben wählen. Bei rechtswidrigen Inhalten: Sag, warum es
            rechtswidrig ist (welches Gesetz, falls du es kennst), und bestätige, dass die Meldung
            in gutem Glauben erfolgt.
          </li>
          <li>
            Die Moderation prüft Meldungen. Sie kann einen Beitrag verbergen, einen Kommentar
            entfernen oder ein Konto für 1, 7 oder 30 Tage oder bis auf Weiteres sperren. Die
            Mitteilung, die du erhältst, nennt die Regel, auf der die Entscheidung beruht, den Grund
            und wie du Einspruch einlegst.
          </li>
          <li>
            Wer etwas gemeldet hat, erfährt, was entschieden wurde: dass gehandelt wurde, oder dass
            alles in Ordnung war.
          </li>
          <li>
            Was mehrere Leute melden, kann verborgen werden, bis die Moderation es prüft; es kommt
            zurück, wenn die Meldungen unbegründet waren. Dieser Schritt ist automatisch, und du
            erfährst, wenn er passiert; jede bleibende Entscheidung trifft ein Mensch.
          </li>
          <li>
            Links werden ebenso automatisch geprüft, nach festen Regeln und ohne KI: Ein Beitrag
            oder Kommentar wartet auf die Moderation, wenn er auf eine Website auf einer Liste von
            Phishing-, Schadsoftware- oder Spam-Seiten verlinkt (der eigenen Liste der Moderation
            und der von Google), und bei einem Konto in seinen ersten zwei Tagen, wenn er einen
            Kurzlink (etwa bit.ly) enthält oder ein Kommentar mit irgendeinem Link ist. Ebenso ein
            Kommentar, der auf eine Website verlinkt, die dasselbe Konto an dem Tag schon in drei
            Kommentaren verlinkt hat. Du erfährst, wenn das passiert, und wer von der Moderation es
            ansieht, entscheidet.
          </li>
          <li>
            Beiträge von Konten, die jünger als drei Tage sind, erscheinen noch nicht unter
            Entdecken, Themen oder Im Trend; auf der eigenen Seite und in den Feeds der Follower
            sind sie von Anfang an.
          </li>
          <li>
            Du kannst außerdem jede Person blockieren: Sie kann dir dann nicht mehr folgen,
            kommentieren oder reagieren.
          </li>
          <li>
            Für einen Einspruch gegen eine Entscheidung schreib an{' '}
            <a href={`mailto:${OPERATOR.contact}`}>{OPERATOR.contact}</a>; ein Mensch sieht sie sich
            noch einmal an und antwortet dir. Um etwas von außerhalb der App zu melden
            (rechtswidrige Inhalte, Urheberrecht), schreib an{' '}
            <a href={`mailto:${OPERATOR.abuse}`}>{OPERATOR.abuse}</a> mit dem Link, dem, was daran
            nicht stimmt, und wie wir dich erreichen.
          </li>
        </ul>
      </Part>
    </>
  );
}
