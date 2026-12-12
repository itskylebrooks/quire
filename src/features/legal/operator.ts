/**
 * Who runs Quire, for the Terms, the Privacy policy, the Content rules and the Impressum. A detail
 * left null is left out of the texts, not shown as a blank: fill in the rest as it's decided
 * (docs/deploying.md §8).
 *
 * Plain constants only: the notifications panel and the welcome step (client components) read
 * the contact addresses and the Terms' version from here.
 */
export const OPERATOR = {
  /** The person or company legally responsible for Quire (the legal name; a pen name won't do). */
  name: 'Kirill Bobrov',
  /** The name the operator is known by publicly, shown beside the legal one when they differ. */
  alias: 'Kyle Brooks' as string | null,
  /**
   * Postal address: required for an EU operator's privacy policy, and in the Impressum before
   * Quire opens to the public.
   */
  address: null as string | null,
  /** The email address in the Impressum, for reaching the operator directly (§ 5 DDG). */
  email: 'official@kylebrooks.me',
  /** Whose courts and laws apply, in each language the texts exist in. */
  governingLaw: {
    en: 'the laws of Germany',
    de: 'das Recht der Bundesrepublik Deutschland',
  },
  /** Which language's text governs when the versions differ; the other says it's a translation. */
  governingText: 'de' as 'de' | 'en',
  /** General questions and appeals against moderation. */
  contact: 'hello@quire.blog',
  /** Privacy requests: access, deletion, objection. */
  privacy: 'privacy@quire.blog',
  /** Reports from outside the app: abuse, illegal content, copyright. */
  abuse: 'abuse@quire.blog',
  /** The contact form, the second way to reach the operator besides the Impressum's email. */
  contactForm: '/contact',
  /**
   * Points of contact under the Digital Services Act: for authorities of the member states, the
   * Commission and the Board (Art. 11), and for the people who use Quire (Art. 12), with the
   * languages they can write in.
   */
  dsa: {
    authorities: 'abuse@quire.blog',
    users: 'hello@quire.blog',
    languages: 'English and German',
  },
  /** The youngest age at which someone may have an account. */
  minimumAge: 16,
  /** When the current versions took effect (YYYY-MM-DD). */
  effective: '2026-10-26',
  /**
   * The data protection authority a reader can complain to: the one for the operator's seat,
   * e.g. "Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit" with its site.
   */
  authority: {
    name: 'Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit',
    url: 'https://datenschutz-hamburg.de',
  },
  /** Where data lives (e.g. "the EU (Frankfurt)") and how transfers outside the EU are covered. */
  storage: {
    /** Read in both languages ("Your data is stored in…", "Deine Daten werden gespeichert in…"). */
    region: 'Frankfurt am Main (EU)' as string | null,
    transfers: null as string | null,
  },
  /** Where photos, emails and errors are handled; the policy names each processor. */
  processors: {
    host: 'Vercel Inc. (hosting)',
    database: 'Supabase Inc. (database, sign-in, photo storage)',
    email:
      'Plus Five Five, Inc. (Resend: sign-in codes and notification emails, sent from the EU)' as
        string | null,
    /** The nightly copy of photos (docs/deploying.md §6). */
    backup: 'Cloudflare, Inc. (R2: the nightly copy of photos, kept in the EU)' as string | null,
    botCheck: 'Cloudflare, Inc. (bot check on sign-in)',
    /**
     * Google Web Risk, which checks links against lists of unsafe sites (src/features/screening).
     * Null while WEB_RISK_API_KEY isn't set. The name is the contracting party of a Google Cloud
     * account billed in the EU; check it against the account's terms.
     */
    linkCheck:
      'Google Cloud EMEA Limited (Web Risk: links in posts, comments and profiles checked against lists of unsafe sites; only the address is sent)' as
        string | null,
    errors:
      'Functional Software, Inc. (Sentry: error reports with personal data removed, and feedback you send)',
    /** Sign-in through them is their own service, under their own privacy policies. */
    signIn: 'Google LLC and Apple Inc. (sign-in, if you choose it)',
  },
};

/**
 * Whether a new account needs an invite link from someone already on Quire. Off since the public
 * release: anyone can sign up, and an invite link still makes its newcomer follow the inviter and
 * ask to be friends. To close sign-ups again, set this to true and enable_signup in
 * supabase/config.toml to false, together (then `supabase config push`).
 */
export const INVITE_ONLY = false;

/**
 * The version of the Terms an account accepts, recorded on its profile: the date the current
 * texts took effect. When that date changes, everyone is asked to accept the new version.
 */
export const TERMS_VERSION = OPERATOR.effective;
