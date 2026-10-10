'use client';

import * as Sentry from '@sentry/nextjs';

/** The form's words, in the reader's language. */
export type FeedbackWords = {
  formTitle: string;
  messageLabel: string;
  messagePlaceholder: string;
  isRequiredLabel: string;
  submitButtonLabel: string;
  cancelButtonLabel: string;
  successMessageText: string;
  addScreenshotButtonLabel: string;
  removeScreenshotButtonLabel: string;
  highlightToolText: string;
  hideToolText: string;
  removeHighlightText: string;
  errorEmptyMessageText: string;
  errorGenericText: string;
  errorTimeoutText: string;
  errorForbiddenText: string;
  errorNoClientText: string;
};

/**
 * Open Sentry's feedback form over the page: in the reader's language and Quire's light or dark
 * look, with the account's id as a tag (so a reply is possible) and the interface language. The
 * form is added for this one use and removed when it closes.
 */
export async function openFeedback(
  words: FeedbackWords,
  who: { userId: string; locale: string },
): Promise<boolean> {
  const feedback = Sentry.getFeedback();
  if (!feedback) return false;
  const chosen = document.documentElement.dataset.theme;
  const form = await feedback.createForm({
    ...words,
    colorScheme: chosen === 'light' || chosen === 'dark' ? chosen : 'system',
    tags: { user: who.userId, locale: who.locale },
    onFormClose: () => form.removeFromDom(),
    onFormSubmitted: () => form.removeFromDom(),
  });
  form.appendToDom();
  form.open();
  return true;
}
