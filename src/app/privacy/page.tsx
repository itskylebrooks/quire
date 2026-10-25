import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Fill, LegalPage, Part } from '@features/legal/legal-page';
import { OPERATOR } from '@features/legal/operator';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('Legal'))('privacy') };
}

/**
 * The Privacy policy: what Quire keeps, for how long, who handles it, and the reader's rights.
 * Every claim here matches the code (retention in the database, cookies in the middleware); keep
 * them in step.
 */
export default function PrivacyPage() {
  const { processors } = OPERATOR;
  return (
    <LegalPage page="privacy">
      <Part title="Who is responsible">
        <p>
          <Fill value={OPERATOR.name} missing="operator's legal name" />,{' '}
          <Fill value={OPERATOR.address} missing="postal address" />, is responsible for your data
          on Quire. Write to <a href={`mailto:${OPERATOR.contact}`}>{OPERATOR.contact}</a> with any
          question or request.
        </p>
      </Part>

      <Part title="What Quire keeps">
        <ul>
          <li>
            <strong>Your account:</strong> your email address (to send sign-in codes), when you
            confirmed you&apos;re at least {OPERATOR.minimumAge}, and if you sign in with Google or
            Apple, the account ID they give us.
          </li>
          <li>
            <strong>Your profile and blog:</strong> handle, name, bio, photo, website, sections,
            links and settings, and the language you use Quire in.
          </li>
          <li>
            <strong>What you write and do:</strong> posts and drafts, photos, comments, reactions,
            recommendations, follows, friends and friend requests, blocks, Read later, followed
            topics, and reports you send.
          </li>
          <li>
            <strong>Notifications:</strong> kept for 30 days; notices from moderators for a year.
          </li>
          <li>
            <strong>Browser notifications:</strong> for each device where you switch them on, the
            address your browser gives us to reach it, and the browser&apos;s name.
          </li>
          <li>
            <strong>Views:</strong> one per reader per post per day, for writers&apos; stats. For
            someone signed out it&apos;s a keyed hash, never the network address itself; writers see
            only numbers.
          </li>
          <li>
            <strong>Feedback you send</strong> (from the account menu): your words, a screenshot if
            you add one, the page you were on, your account ID and language, so we can follow up.
            Our error tracker keeps it for 90 days at most.
          </li>
          <li>
            <strong>Moderation:</strong> reports and what moderators did about them, with reasons,
            kept to handle appeals and repeat abuse.
          </li>
        </ul>
      </Part>

      <Part title="What Quire doesn't do">
        <ul>
          <li>No ads, no advertising trackers, no selling or sharing data for marketing.</li>
          <li>No analytics cookies; stats come from the views described above.</li>
          <li>
            Photos are redrawn in your browser before upload, which strips camera data such as
            location.
          </li>
        </ul>
      </Part>

      <Part title="Cookies and local storage">
        <p>Only what Quire needs to work, so no consent banner:</p>
        <ul>
          <li>the sign-in session (Supabase), to keep you signed in;</li>
          <li>
            <code>quire-locale</code> and <code>theme</code>, your language and light or dark;
          </li>
          <li>
            <code>quire-tz</code>, your time zone as your browser reports it, so dates and times
            show in yours;
          </li>
          <li>
            <code>quire-handle</code>, which remembers your account has finished setting up;
          </li>
          <li>
            <code>quire-invite</code>, whose invite link you came through, until your account is set
            up (a week at most), so it can ask them to be friends;
          </li>
          <li>
            in the browser&apos;s own storage, which editor blocks you use most, to list them first.
          </li>
        </ul>
        <p>
          The bot check (Cloudflare Turnstile) on the sign-in page, where it&apos;s shown, looks at
          how the page was loaded and used to tell people from scripts, without cookies for
          tracking.
        </p>
      </Part>

      <Part title="Who handles it for us">
        <ul>
          <li>{processors.host}</li>
          <li>{processors.database}</li>
          <li>
            <Fill value={processors.email} missing="email provider, e.g. Resend (sending email)" />
          </li>
          <li>{processors.botCheck}</li>
          <li>{processors.errors}</li>
          <li>
            Your browser&apos;s push service (Apple, Google or Mozilla) delivers browser
            notifications; their content is encrypted so only your device can read it.
          </li>
        </ul>
        <p>
          Each works under a contract that limits it to providing its service.{' '}
          <Fill
            value={null}
            missing="where data is stored (e.g. EU region) and transfer safeguards"
          />
        </p>
      </Part>

      <Part title="Why, and on what basis">
        <p>
          To provide Quire as you asked (your account, your blog, what you choose to receive):
          that&apos;s the contract between us. To keep it safe (moderation, rate limits, the bot
          check, error reports with personal data removed): our legitimate interest in a service
          free of abuse. Two kinds of email are on when you join: new posts from blogs you follow,
          and a daily email about replies you haven&apos;t read. Digests stay off until you switch
          them on. Change any of them in Settings → Notifications; each email can also be stopped
          with one click.
        </p>
      </Part>

      <Part title="Your rights">
        <ul>
          <li>Download all your data as JSON, in Settings → Account.</li>
          <li>
            Delete your account there too; it&apos;s gone at once, except comments others replied
            to, which stay blank under &ldquo;Deleted account&rdquo;, and backups: the
            database&apos;s roll over within 7 days, the copy of photos keeps deleted ones for 30
            days, then they&apos;re gone.
          </li>
          <li>Correct your profile and settings at any time.</li>
          <li>
            Ask us about, object to, or restrict how your data is used:{' '}
            <a href={`mailto:${OPERATOR.contact}`}>{OPERATOR.contact}</a>. You can also complain to
            your data protection authority.
          </li>
        </ul>
      </Part>
    </LegalPage>
  );
}
