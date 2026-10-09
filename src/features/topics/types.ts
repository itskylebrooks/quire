import { useTranslations } from 'next-intl';

/** A curated topic. Posts have up to MAX_POST_TOPICS of them. */
export type Topic = { slug: string; name: string };

export const MAX_POST_TOPICS = 3;
/** Topics a new account picks to start with, so its Topics feed has something from day one. */
export const MIN_START_TOPICS = 3;

export const TOPIC_SLUG = /^[a-z0-9-]{2,40}$/;

export const topicPath = (slug: string) => `/topics/${slug}`;

/** Topic names in the reader's language (the database holds the English ones). */
export function useTopicName(): (topic: Topic) => string {
  const t = useTranslations('Topics.names');
  return (topic) => (t.has(topic.slug as never) ? t(topic.slug as never) : topic.name);
}

/** Topics in the alphabetical order of their names in the reader's language. */
export function sortTopics<T extends Topic>(
  topics: T[],
  name: (topic: Topic) => string,
  locale: string,
): T[] {
  const collator = new Intl.Collator(locale);
  return [...topics].sort((a, b) => collator.compare(name(a), name(b)));
}
