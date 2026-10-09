'use server';

import { redirect } from 'next/navigation';

import { type UnsubscribeScope, unsubscribeQuery, verifyUnsubscribe } from './tokens';
import { applyUnsubscribe } from './unsubscribe';

/** The confirm button on /email/unsubscribe. */
export async function confirmUnsubscribe(user: string, scope: string, token: string) {
  if (!verifyUnsubscribe(user, scope, token)) redirect('/email/unsubscribe');
  const done = await applyUnsubscribe(user, scope as UnsubscribeScope);
  redirect(
    `/email/unsubscribe?${unsubscribeQuery(user, scope as UnsubscribeScope)}&${done ? 'done=1' : 'failed=1'}`,
  );
}
