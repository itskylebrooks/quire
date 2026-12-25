import { describe, expect, it, vi } from 'vitest';

import { cronStep } from '@shared/lib/cron-monitor';

describe('a part of a scheduled job', () => {
  it('hands back what it made when it finishes in time', async () => {
    await expect(cronStep('push-send', Promise.resolve({ sent: 2 }), 50)).resolves.toEqual({
      sent: 2,
    });
  });

  it('fails with its own error when it breaks', async () => {
    await expect(
      cronStep('push-send', Promise.reject(new Error('no database')), 50),
    ).rejects.toThrow('no database');
  });

  it('fails by name when it hangs, and is no longer waited for', async () => {
    vi.useFakeTimers();
    try {
      const hung = cronStep('screening-sweep', new Promise(() => {}), 270_000);
      const outcome = expect(hung).rejects.toThrow('screening-sweep was still running after 270 s');
      await vi.advanceTimersByTimeAsync(270_000);
      await outcome;
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves no timer behind once it has finished', async () => {
    vi.useFakeTimers();
    try {
      await cronStep('email-send', Promise.resolve(1), 270_000);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
