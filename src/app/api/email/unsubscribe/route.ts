import { verifyUnsubscribe } from '@features/email/tokens';
import { applyUnsubscribe } from '@features/email/unsubscribe';

export const dynamic = 'force-dynamic';

/**
 * One-click unsubscribe (RFC 8058): mail apps POST here from the List-Unsubscribe header. Only a
 * POST changes anything, so link scanners following URLs can't unsubscribe anyone.
 */
export async function POST(request: Request) {
  const params = new URL(request.url).searchParams;
  const [user, scope, token] = [params.get('u'), params.get('s'), params.get('t')];
  if (!verifyUnsubscribe(user, scope, token)) return new Response('Bad link', { status: 400 });
  const done = await applyUnsubscribe(user!, scope as Parameters<typeof applyUnsubscribe>[1]);
  return new Response(done ? 'Unsubscribed' : 'Try again later', { status: done ? 200 : 503 });
}
