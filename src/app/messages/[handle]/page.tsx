import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { friendState } from '@features/friends/queries';
import { findConversation, getMessages } from '@features/messages/queries';
import { Thread } from '@features/messages/thread';
import { isBlocking } from '@features/moderation/queries';
import { toProfile } from '@features/profiles/to-profile';
import { getViewer } from '@features/profiles/viewer';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from('profiles')
    .select('display_name, handle')
    .eq('handle', handle)
    .maybeSingle();
  return {
    title: data ? data.display_name || `@${data.handle}` : undefined,
    robots: { index: false },
  };
}

/** The conversation with one friend, by their handle. */
export default async function ConversationPage({ params }: Props) {
  const { handle } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=/messages/${encodeURIComponent(handle)}`);
  if (handle === viewer.handle) redirect('/messages');
  const supabase = await createSupabaseServerClient();
  const { data: row } = await supabase
    .from('profiles')
    .select('id, handle, display_name, bio, avatar_url')
    .eq('handle', handle)
    .maybeSingle();
  if (!row) notFound();
  const other = toProfile(row);
  const [friend, blocking, conversationId] = await Promise.all([
    friendState(supabase, viewer.id, other.id),
    isBlocking(supabase, viewer.id, other.id),
    findConversation(supabase, viewer.id, other.id),
  ]);
  const { messages, more } = conversationId
    ? await getMessages(supabase, conversationId)
    : { messages: [], more: false };
  return (
    <Thread
      key={other.id}
      viewerId={viewer.id}
      other={other}
      conversationId={conversationId}
      initial={messages}
      hasOlder={more}
      canSend={friend === 'friends' && !blocking}
      blocking={blocking}
    />
  );
}
