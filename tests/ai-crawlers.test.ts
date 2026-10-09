import { describe, expect, it } from 'vitest';

import { isAiCrawler } from '@shared/lib/ai-crawlers';

describe('AI crawlers', () => {
  it('are recognized by their user agents', () => {
    for (const agent of [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
      'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
      'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
      'OAI-SearchBot/1.0; +https://openai.com/searchbot',
      'CCBot/2.0 (https://commoncrawl.org/faq/)',
      'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
    ]) {
      expect(isAiCrawler(agent), agent).toBe(true);
    }
  });

  it('leave people, their assistants’ one-off fetches and search engines alone', () => {
    for (const agent of [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
      'Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)',
      'Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    ]) {
      expect(isAiCrawler(agent), agent).toBe(false);
    }
    expect(isAiCrawler(null)).toBe(false);
  });
});
