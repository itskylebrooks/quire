'use server';

import { getTranslations } from 'next-intl/server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { fail } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';

import { sendToDevice } from './dispatch';
import { isAllowedPushEndpoint } from './endpoints';
import { PUSH_KINDS, type PushKind } from './kinds';

const Subscription = z.object({
  endpoint: z.string().max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(10).max(100) }),
});

/** This device starts getting pushes for the signed-in person. */
export async function savePushSubscription(input: unknown): Promise<ActionResult> {
  const parsed = Subscription.safeParse(input);
  if (!parsed.success || !isAllowedPushEndpoint(parsed.data.endpoint)) {
    return await fail('pushUnsupported');
  }
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const userAgent = (await headers()).get('user-agent') ?? '';
  const { error } = await supabase.rpc('register_push_subscription', {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
    p_user_agent: userAgent.slice(0, 300),
  });
  return error ? await fail('pushOnFailed') : { ok: true };
}

/** This device stops getting pushes. */
export async function removePushSubscription(endpoint: string): Promise<ActionResult> {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return await fail('unknownDevice');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', endpoint)
    .eq('user_id', userId);
  return error ? await fail('pushOffFailed') : { ok: true };
}

export async function setPushKinds(kinds: string[]): Promise<ActionResult> {
  const parsed = z
    .array(z.enum(PUSH_KINDS as [PushKind, ...PushKind[]]))
    .max(PUSH_KINDS.length)
    .safeParse(kinds);
  if (!parsed.success) return await fail('unknownPushKind');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase
    .from('profiles')
    .update({ push_kinds: [...new Set(parsed.data)] })
    .eq('id', userId);
  return error ? await fail('saveThatFailed') : { ok: true };
}

/** A test notification to this device (only ever one of your own). */
export async function sendTestPush(endpoint: string): Promise<ActionResult> {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return await fail('unknownDevice');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { data: device } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('endpoint', endpoint)
    .eq('user_id', userId)
    .maybeSingle();
  if (!device) return await fail('pushNotOn');
  const outcome = await sendToDevice(device, {
    title: 'Quire',
    body: (await getTranslations('PushMessages'))('testBody'),
    url: '/notifications',
    tag: 'test',
  });
  if (outcome === 'gone') {
    await supabase.from('push_subscriptions').delete().eq('id', device.id);
    return await fail('deviceForgotten');
  }
  return outcome === 'sent' ? { ok: true } : await fail('pushRejected');
}
