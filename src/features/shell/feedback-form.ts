'use client';

import { feedbackIntegration } from '@sentry/nextjs';

import { feedbackOptions } from '@shared/lib/feedback';

/**
 * Sentry's feedback form (the dialog, the screenshot tool), in a chunk of its own: it joins
 * Sentry the first time someone opens Send feedback (see feedback.ts), so every other page load
 * carries only the error reporting itself.
 */
export const feedbackForm = () => feedbackIntegration(feedbackOptions);
