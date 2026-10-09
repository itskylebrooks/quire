import 'server-only';

import { getTranslations } from 'next-intl/server';

import type { Topic } from './types';

/** Topic names in the reader's language, for async server components. */
export async function getTopicName(): Promise<(topic: Topic) => string> {
  const t = await getTranslations('Topics.names');
  return (topic) => (t.has(topic.slug as never) ? t(topic.slug as never) : topic.name);
}
