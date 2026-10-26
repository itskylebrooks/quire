import { Fill, Part } from '../../legal-page';
import { OPERATOR } from '../../operator';

/**
 * The Privacy policy: what Quire keeps, for how long, who handles it, and the reader's rights.
 * Every claim here matches the code (retention in the database, cookies in the middleware); keep
 * them in step.
 */
export function Privacy() {
  const { processors, storage } = OPERATOR;
  return (
    <>
      <Part title="In short">
        <ul>
          <li>No ads, no trackers, no analytics cookies, nothing sold or shared for marketing.</li>
          <li>
            Quire keeps what it needs to run your account and blog, and says below for how long.
          </li>
          <li>Players from other sites load only when you tap them.</li>
          <li>You can download everything, or delete your account, in Settings at any time.</li>
        </ul>
      </Part>

      <Part title="Who is responsible">
        <p>
          <Fill value={OPERATOR.name} missing="operator's legal name" />,{' '}
          <Fill value={OPERATOR.address} missing="postal address" />, is responsible for your data
          on Quire. Write to <a href={`mailto:${OPERATOR.privacy}`}>{OPERATOR.privacy}</a> with any
          question or request about your data.
        </p>
      </Part>

      <Part title="What Quire keeps">
        <ul>
          <li>
            <strong>Your account:</strong> your email address (to send sign-in codes), when you
            confirmed you&apos;re at least {OPERATOR.minimumAge}, which version of the Terms you
            accepted and when, and if you sign in with Google or Apple, the account ID they give us.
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
            <strong>Notifications:</strong> kept for 30 days; notices from moderators about your own
            content, for a year.
          </li>
          <li>
            <strong>Browser notifications:</strong> for each device where you switch them on, the
            address your browser gives us to reach it, and the browser&apos;s name.
          </li>
          <li>
            <strong>Views:</strong> one per reader per post per day, for writers&apos; stats and the
            ranked feeds. Signed in, the record says it was you for 90 days (so the feed can lower
            what you&apos;ve read); after that it&apos;s unlinked from you and kept only as a count,
            up to a year. Signed out, it&apos;s a keyed hash from the start, never the network
            address itself. Writers see only numbers.
          </li>
          <li>
            <strong>Feedback you send</strong> (from the account menu): your words, a screenshot if
            you add one, the page you were on, your account ID and language, so we can follow up.
            Our error tracker keeps it for 90 days at most.
          </li>
          <li>
            <strong>Messages through the contact form:</strong> your name, email address and message
            go to us as an email and are answered from our mailbox; Quire itself keeps nothing of
            them.
          </li>
          <li>
            <strong>Moderation:</strong> reports (with your explanation and, for illegal content,
            your statement that it&apos;s made in good faith), and what moderators did about them,
            with the rule and the reason. Kept to handle appeals and repeat abuse, and because the
            law asks for a record of such decisions.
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
          <li>
            No decisions about you are made by a program alone: a person decides what moderation
            does. Content that several readers report can be hidden automatically until a person
            looks at it; you&apos;re told when that happens.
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

      <Part title="Players from other sites">
        <p>
          A post may contain a video, a tweet, a channel post or a track from YouTube, Vimeo, X,
          Telegram or Spotify. Quire shows a placeholder with the provider&apos;s name; nothing is
          sent to them until you tap it. When you do, your browser loads the player from them
          directly, so they learn your network address and may set their own cookies, under their
          own privacy policies.
        </p>
      </Part>

      <Part title="Who handles it for us">
        <ul>
          <li>{processors.host}</li>
          <li>{processors.database}</li>
          <li>
            <Fill value={processors.email} missing="email provider, e.g. Resend (sending email)" />
          </li>
          <li>
            <Fill
              value={processors.backup}
              missing="photo backup store, e.g. Cloudflare, Inc. (a nightly copy of photos)"
            />
          </li>
          <li>{processors.botCheck}</li>
          <li>{processors.errors}</li>
          <li>
            Your browser&apos;s push service (Apple, Google or Mozilla) delivers browser
            notifications; their content is encrypted so only your device can read it.
          </li>
        </ul>
        <p>
          Each works under a contract that limits it to providing its service. {processors.signIn}{' '}
          are not working for us: signing in through them is their own service, under their own
          privacy policies.
        </p>
        <p>
          Your data is stored in{' '}
          <Fill value={storage.region} missing="where data is stored, e.g. the EU (Frankfurt)" />.{' '}
          <Fill
            value={storage.transfers}
            missing="how transfers outside the EU are covered, e.g. the EU-US Data Privacy Framework and standard contractual clauses"
          />
        </p>
      </Part>

      <Part title="Why, and on what basis">
        <p>
          To provide Quire as you asked (your account, your blog, what you choose to receive):
          that&apos;s the contract between us (GDPR Art. 6 (1) b). To keep it safe (moderation, rate
          limits, the bot check, error reports with personal data removed, the view counts that feed
          the ranked feeds): our legitimate interest in a service free of abuse that surfaces good
          writing (Art. 6 (1) f). To record moderation decisions and answer the people who report: a
          legal obligation under the Digital Services Act (Art. 6 (1) c). Two kinds of email are on
          when you join: new posts from blogs you follow, and a daily email about replies you
          haven&apos;t read. Digests stay off until you switch them on. Change any of them in
          Settings → Notifications; each email can also be stopped with one click.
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
            <a href={`mailto:${OPERATOR.privacy}`}>{OPERATOR.privacy}</a>.
          </li>
          <li>
            Complain to a data protection authority: the one where you live, or ours,{' '}
            {OPERATOR.authority ? (
              <a href={OPERATOR.authority.url}>{OPERATOR.authority.name}</a>
            ) : (
              <Fill value={null} missing="the operator's supervisory authority, with a link" />
            )}
            .
          </li>
        </ul>
      </Part>
    </>
  );
}
