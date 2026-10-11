import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { Fill, LegalPage, Part } from '@features/legal/legal-page';
import { OPERATOR } from '@features/legal/operator';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('Legal'))('impressum') };
}

/**
 * Who runs Quire, as German law asks of a site run from Germany (§ 5 DDG, and § 18 (2) MStV for
 * Quire's own posts): name, postal address and a way to write directly. The details come from
 * OPERATOR and show as blanks until filled in.
 */
export default function ImpressumPage() {
  const name = <Fill value={OPERATOR.name} missing="your full name" />;
  const address = <Fill value={OPERATOR.address} missing="postal address" />;
  const email = OPERATOR.email ? (
    <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>
  ) : (
    <Fill value={null} missing="email address" />
  );
  return (
    <LegalPage page="impressum">
      <Part title="Information according to § 5 DDG">
        <p>
          {name}
          <br />
          {address}
        </p>
      </Part>

      <Part title="Contact">
        <p>Email: {email}</p>
      </Part>

      <Part title="Responsible for content according to § 18 (2) MStV">
        <p>
          {name}, {address}
        </p>
      </Part>

      <Part title="Posts on Quire">
        <p>
          Posts, photos and comments on Quire are written by the people who publish them, and they
          are responsible for them. To report something that breaks the law or the{' '}
          <Link href="/rules">Content rules</Link>, use Report on the post, or write to{' '}
          <a href={`mailto:${OPERATOR.abuse}`}>{OPERATOR.abuse}</a>.
        </p>
      </Part>
    </LegalPage>
  );
}
