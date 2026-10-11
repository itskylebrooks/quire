/**
 * Who runs Quire, for the Terms, the Privacy policy, the Content rules and the Impressum. Fill in every null and
 * have the texts reviewed before opening sign-ups (docs/launch.md §8); until then the pages show
 * what's missing and say they're a draft.
 */
export const OPERATOR = {
  /** The person or company legally responsible for Quire. */
  name: null as string | null,
  /** Postal address (required for an EU operator's privacy policy, and in the Impressum). */
  address: null as string | null,
  /** The email address in the Impressum, for reaching the operator directly (§ 5 DDG). */
  email: null as string | null,
  /** Whose courts and laws apply, e.g. "the laws of Germany". */
  governingLaw: null as string | null,
  /** General questions, privacy requests, appeals against moderation. */
  contact: 'hello@quire.blog',
  /** Reports from outside the app: abuse, illegal content, copyright. */
  abuse: 'abuse@quire.blog',
  /** The youngest age at which someone may have an account. */
  minimumAge: 16,
  /** When the current versions took effect (YYYY-MM-DD). */
  effective: null as string | null,
  /** Where photos, emails and errors are handled; the policy names each processor. */
  processors: {
    host: 'Vercel Inc. (hosting)',
    database: 'Supabase Inc. (database, sign-in, photo storage)',
    email: null as string | null,
    botCheck: 'Cloudflare, Inc. (bot check on the subscribe box and sign-in)',
    errors:
      'Functional Software, Inc. (Sentry: error reports with personal data removed, and feedback you send)',
  },
};

/** True until the texts are reviewed and every blank above is filled in. */
export const LEGAL_DRAFT = true;
