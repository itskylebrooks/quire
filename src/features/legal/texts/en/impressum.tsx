import Link from 'next/link';

import { Fill, Part } from '../../legal-page';
import { OPERATOR } from '../../operator';

/**
 * Who runs Quire, as German law asks of a site run from Germany (§ 5 DDG, and § 18 (2) MStV for
 * Quire's own posts), and the points of contact the Digital Services Act asks of a hosting
 * service (Art. 11 and 12). The details come from OPERATOR and show as blanks until filled in.
 */
export function Impressum() {
  const name = (
    <>
      <Fill value={OPERATOR.name} missing="your full name" />
      {OPERATOR.alias && OPERATOR.alias !== OPERATOR.name && <> (known as {OPERATOR.alias})</>}
    </>
  );
  const address = <Fill value={OPERATOR.address} missing="postal address" />;
  const email = OPERATOR.email ? (
    <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>
  ) : (
    <Fill value={null} missing="email address" />
  );
  return (
    <>
      <Part title="Information according to § 5 DDG">
        <p>
          {name}
          <br />
          {address}
        </p>
      </Part>

      <Part title="Contact">
        <p>
          Email: {email}
          <br />
          Or use the <Link href={OPERATOR.contactForm}>contact form</Link>; it reaches the same
          mailbox.
        </p>
      </Part>

      <Part title="Responsible for content according to § 18 (2) MStV">
        <p>
          {name}, {address}
        </p>
      </Part>

      <Part title="Points of contact under the Digital Services Act">
        <p>
          For the authorities of the member states, the European Commission and the European Board
          for Digital Services (Art. 11 DSA):{' '}
          <a href={`mailto:${OPERATOR.dsa.authorities}`}>{OPERATOR.dsa.authorities}</a>.
        </p>
        <p>
          For people who use Quire (Art. 12 DSA):{' '}
          <a href={`mailto:${OPERATOR.dsa.users}`}>{OPERATOR.dsa.users}</a>. You can write in{' '}
          {OPERATOR.dsa.languages}.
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
    </>
  );
}
