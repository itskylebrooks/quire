import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { Fill, LegalPage, Part } from '@features/legal/legal-page';
import { OPERATOR } from '@features/legal/operator';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('Legal'))('terms') };
}

/** The Terms of Service. A draft in plain words until it's reviewed (features/legal/operator.ts). */
export default function TermsPage() {
  return (
    <LegalPage page="terms">
      <Part title="Who we are">
        <p>
          Quire (quire.blog) is run by{' '}
          <Fill value={OPERATOR.name} missing="operator's legal name" />
          , <Fill value={OPERATOR.address} missing="postal address" />. These terms are the
          agreement between you and us when you use Quire, with or without an account. By creating
          an account or using Quire, you accept them.
        </p>
      </Part>

      <Part title="Your account">
        <ul>
          <li>
            You must be at least {OPERATOR.minimumAge} years old to have an account, and you confirm
            it when you set up your blog.
          </li>
          <li>
            An account is for one person. Keep access to your email address safe: signing in sends a
            code there.
          </li>
          <li>
            Your handle is your address on Quire. Handles that pretend to be someone else, or that
            are reserved, may be refused or taken back.
          </li>
          <li>
            New accounts follow @quire, Quire&apos;s own blog, where we post updates about the app.
            They come to your feed, never by email, and you can unfollow at any time.
          </li>
          <li>
            You can download everything you&apos;ve put on Quire, and delete your account, at any
            time in Settings.
          </li>
        </ul>
      </Part>

      <Part title="Your writing">
        <p>
          What you write and the photos you upload stay yours. To run Quire, you allow us to store
          them, show them to the people you chose (everyone, or your friends for Friends posts and
          sections), and send them out the ways Quire works: feeds, search, RSS, emails to your
          followers, and link previews. This permission ends when you delete a post or your account,
          except for copies already sent (emails, for instance) and comments others replied to,
          which stay, blank, under &ldquo;Deleted account&rdquo;.
        </p>
        <p>
          Only post what you have the right to post. You are responsible for what you publish and
          must follow the <Link href="/rules">Content rules</Link>.
        </p>
      </Part>

      <Part title="Moderation">
        <p>
          Anyone can report a post, comment or account. Moderators may hide posts, remove comments,
          or suspend accounts that break the rules, and every action is recorded with its reason.
          You get a notice when something of yours is hidden or your account is suspended. If you
          think a decision was wrong, write to{' '}
          <a href={`mailto:${OPERATOR.contact}`}>{OPERATOR.contact}</a>. We may also close an
          account that seriously or repeatedly breaks these terms.
        </p>
      </Part>

      <Part title="Emails">
        <p>
          Quire emails only people with an account, as their settings say (new-post and reply emails
          are on for a new account, and either can be switched off). Every email Quire sends says
          why it came and has a one-click way to stop it. Don&apos;t use Quire to send anyone
          messages they didn&apos;t ask for.
        </p>
      </Part>

      <Part title="What Quire promises, and what it doesn't">
        <p>
          Quire is free and provided as it is. We work to keep it running and your writing safe,
          with daily backups, but we can&apos;t promise it will always be available or free of
          errors. As far as the law allows, we are not liable for indirect losses or for losses
          caused by things outside our control. Nothing here limits rights you have by law as a
          consumer.
        </p>
      </Part>

      <Part title="Changes">
        <p>
          We may change these terms. For changes that matter, we tell account holders at least 30
          days ahead, in the app or by email. If you keep using Quire after that, the new terms
          apply; if you don&apos;t accept them, you can delete your account.
        </p>
      </Part>

      <Part title="Law and contact">
        <p>
          These terms are governed by{' '}
          <Fill value={OPERATOR.governingLaw} missing="governing law, e.g. the laws of Germany" />.
          Questions: <a href={`mailto:${OPERATOR.contact}`}>{OPERATOR.contact}</a>.
        </p>
      </Part>
    </LegalPage>
  );
}
