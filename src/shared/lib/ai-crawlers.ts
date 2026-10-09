/**
 * AI crawlers: bots that collect pages to train models or to answer from in AI search. Quire
 * blocks them on every page, for every writer: robots.txt asks them to stay out, and the
 * middleware refuses the ones that ask anyway (some names below are robots.txt tokens only).
 *
 * Not on the list, on purpose: fetches a person asks for in the moment (ChatGPT-User,
 * Claude-User, Perplexity-User, MistralAI-User, meta-externalfetcher), which act like a browser
 * opening a link, and ordinary search engines, which a writer allows or not in Settings.
 */
export const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ClaudeBot',
  'Claude-SearchBot',
  'anthropic-ai',
  'Claude-Web',
  'CCBot',
  'PerplexityBot',
  'Google-Extended',
  'Applebot-Extended',
  'Bytespider',
  'Amazonbot',
  'Meta-ExternalAgent',
  'FacebookBot',
  'cohere-ai',
  'cohere-training-data-crawler',
  'Diffbot',
  'ImagesiftBot',
  'Omgilibot',
  'omgili',
  'YouBot',
  'Timpibot',
  'AI2Bot',
  'Ai2Bot-Dolma',
  'DuckAssistBot',
  'PanguBot',
  'Kangaroo Bot',
  'Webzio-Extended',
  'MistralAI-Index',
] as const;

const pattern = new RegExp(
  AI_CRAWLERS.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
  'i',
);

/** Whether a request's user agent is one of the AI crawlers above. */
export const isAiCrawler = (userAgent: string | null) => !!userAgent && pattern.test(userAgent);
