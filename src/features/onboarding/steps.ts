import { safeNextPath } from '@shared/lib/safe-next';

/**
 * The welcome's optional steps, once the handle and name are saved: the person's own invite
 * link, then topics while Topics is on. Each is its own address, so a reload stays on it, and
 * each carries where the welcome ends.
 */
export type WelcomeStep = 'invite' | 'topics';

export const welcomeStepPath = (step: WelcomeStep, next: string) =>
  `/welcome?step=${step}&next=${encodeURIComponent(safeNextPath(next))}`;
