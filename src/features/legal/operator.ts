/**
 * Who runs Quire, for the Terms, the Privacy policy, the Content rules and the Impressum. Fill in
 * every null and have the texts reviewed before opening sign-ups (docs/launch.md §8); until then
 * the pages show what's missing and say they're a draft.
 *
 * Plain constants only: the notifications panel and the welcome step (client components) read
 * the contact addresses and the Terms' version from here.
 */
export const OPERATOR = {
  /** The person or company legally responsible for Quire (the legal name; a pen name won't do). */
  name: 'Kirill Bobrov' as string | null,
  /** The name the operator is known by publicly, shown beside the legal one when they differ. */
  alias: 'Kyle Brooks' as string | null,
  /** Postal address (required for an EU operator's privacy policy, and in the Impressum). */
  address: null as string | null,
  /** The email address in the Impressum, for reaching the operator directly (§ 5 DDG). */
  email: 'official@kylebrooks.me' as string | null,
  /** Whose courts and laws apply, in each language the texts exist in. */
  governingLaw: {
    en: 'the laws of Germany',
    de: 'das Recht der Bundesrepublik Deutschland',
  } as { en: string; de: string } | null,
  /** Which language's text governs when the versions differ; the other says it's a translation. */
  governingText: 'de' as 'de' | 'en' | null,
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
  effective: null as string | null,
  /**
   * The data protection authority a reader can complain to: the one for the operator's seat,
   * e.g. "Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit" with its site.
   */
  authority: {
    name: 'Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit',
    url: 'https://datenschutz-hamburg.de',
  } as { name: string; url: string } | null,
  /** Where data lives (e.g. "the EU (Frankfurt)") and how transfers outside the EU are covered. */
  storage: {
    region: null as string | null,
    transfers: null as string | null,
  },
  /** Where photos, emails and errors are handled; the policy names each processor. */
  processors: {
    host: 'Vercel Inc. (hosting)',
    database: 'Supabase Inc. (database, sign-in, photo storage)',
    email: null as string | null,
    /** The nightly copy of photos (docs/launch.md §6), e.g. "Cloudflare, Inc. (R2)". */
    backup: null as string | null,
    botCheck: 'Cloudflare, Inc. (bot check on sign-in)',
    errors:
      'Functional Software, Inc. (Sentry: error reports with personal data removed, and feedback you send)',
    /** Sign-in through them is their own service, under their own privacy policies. */
    signIn: 'Google LLC and Apple Inc. (sign-in, if you choose it)',
  },
};

/** True until the texts are reviewed and every blank above is filled in. */
export const LEGAL_DRAFT = true;

/**
 * While the Impressum has no postal address, Quire is not open to the public: a new account
 * needs an invite link from someone already on Quire. Fill in the address and this lifts.
 */
export const INVITE_ONLY = OPERATOR.address === null;

/**
 * The version of the Terms an account accepts, recorded on its profile: the date the current
 * texts took effect. When that date changes, everyone is asked to accept the new version.
 */
export const TERMS_VERSION = OPERATOR.effective ?? 'draft';
