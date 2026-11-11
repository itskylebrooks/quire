import { Part } from '../../legal-page';
import { OPERATOR } from '../../operator';

/**
 * The Content rules: what may not be posted, in the same terms as the report reasons (spam,
 * harassment, hate, sexual content, violence, impersonation, illegal content), and what
 * moderators do about it.
 */
export function Rules() {
  return (
    <>
      <p className="mt-8">
        Quire is a quiet place to write and be read. These rules apply to everything on it: posts,
        photos, comments, profiles and handles, public or Friends-only.
      </p>

      <Part title="Not allowed">
        <ul>
          <li>
            <strong>Spam and scams:</strong> mass-posted or automated content, misleading links,
            fake offers, schemes to get money or passwords.
          </li>
          <li>
            <strong>Harassment and bullying:</strong> targeting a person with insults, threats,
            unwanted contact, or by publishing their private details (doxxing).
          </li>
          <li>
            <strong>Hate speech:</strong> attacking people for their race, ethnicity, nationality,
            religion, sex, gender, sexual orientation, disability or illness.
          </li>
          <li>
            <strong>Sexual content:</strong> pornography and sexually explicit images. Never any
            sexual content involving minors; we report it to the authorities.
          </li>
          <li>
            <strong>Violence and threats:</strong> threatening anyone, encouraging violence or
            self-harm, glorifying attacks.
          </li>
          <li>
            <strong>Pretending to be someone else:</strong> posing as another person or
            organization, or a handle or name meant to mislead.
          </li>
          <li>
            <strong>Illegal content:</strong> anything the law forbids, including content that
            infringes someone else&apos;s copyright or other rights.
          </li>
        </ul>
      </Part>

      <Part title="Allowed, with care">
        <p>
          Writing about hard subjects (war, crime, illness, sex, grief) is welcome when it&apos;s to
          inform, remember or understand, not to attack, shock or sell. Criticism of ideas, work and
          public figures is fine; going after private people is not.
        </p>
      </Part>

      <Part title="What happens">
        <ul>
          <li>
            Anyone can report a post, comment or account from its menu, choosing one of the rules
            above. For illegal content, say why it&apos;s illegal (which law, if you know it) and
            confirm the report is made in good faith.
          </li>
          <li>
            Moderators review reports. They can hide a post, remove a comment, or suspend an account
            for 1, 7 or 30 days, or until lifted. The notice you get names the rule the decision
            rests on, gives the reason, and says how to appeal.
          </li>
          <li>Whoever reported something is told what was decided: acted on, or found in order.</li>
          <li>
            Content that several people report may be hidden until a moderator looks at it; it comes
            back if the reports were unfounded. That step is automatic and you are told when it
            happens; every lasting decision is a person&apos;s.
          </li>
          <li>
            Links get the same kind of automatic check, by fixed rules and no AI: a post or comment
            waits for a moderator when it links to a site on a list of phishing, malware or spam
            sites (moderators&apos; own, and Google&apos;s), and, from an account in its first two
            days, when it has a short link (like bit.ly) or is a comment with any link. So does a
            comment linking to a site its writer already linked in three comments that day. You are
            told when it happens, and the moderator who looks decides.
          </li>
          <li>
            Posts from accounts less than three days old don&apos;t appear in Explore, Topics or
            Trending yet; they&apos;re on the writer&apos;s page and in their followers&apos; feeds
            from the start.
          </li>
          <li>You can also block anyone: they can no longer follow you, comment or react.</li>
          <li>
            To appeal a decision, write to{' '}
            <a href={`mailto:${OPERATOR.contact}`}>{OPERATOR.contact}</a>; a person looks at it
            again and answers you. To report something from outside the app (illegal content,
            copyright), write to <a href={`mailto:${OPERATOR.abuse}`}>{OPERATOR.abuse}</a> with the
            link, what&apos;s wrong with it and how to reach you.
          </li>
        </ul>
      </Part>
    </>
  );
}
