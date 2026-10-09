import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { LegalPage, Part } from '@features/legal/legal-page';
import { OPERATOR } from '@features/legal/operator';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('Legal'))('rules') };
}

/**
 * The Content rules: what may not be posted, in the same terms as the report reasons (spam,
 * harassment, hate, sexual content, violence, impersonation), and what moderators do about it.
 */
export default function RulesPage() {
  return (
    <LegalPage page="rules">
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
            <strong>Breaking the law:</strong> content that is illegal, or that infringes someone
            else&apos;s copyright or other rights.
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
          <li>Anyone can report a post, comment or account from its menu.</li>
          <li>
            Moderators review reports. They can hide a post, remove a comment, or suspend an account
            for 1, 7 or 30 days, or until lifted. You get a notice saying what and why.
          </li>
          <li>
            Content that many people report may be hidden until a moderator looks at it; it comes
            back if the reports were unfounded.
          </li>
          <li>You can also block anyone: they can no longer follow you, comment or react.</li>
          <li>
            To report something from outside the app (illegal content, copyright), or to appeal a
            decision, write to <a href={`mailto:${OPERATOR.abuse}`}>{OPERATOR.abuse}</a>.
          </li>
        </ul>
      </Part>
    </LegalPage>
  );
}
