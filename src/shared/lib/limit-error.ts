/**
 * The database's refusals that apply everywhere: a suspended account, an account that hasn't
 * chosen its handle yet, or doing something faster than a person reasonably would. An Errors
 * message key, or null for any other error.
 */
export function limitError(
  error: { hint?: string } | null | undefined,
): 'suspended' | 'handleNeeded' | 'rateLimited' | null {
  if (error?.hint === 'suspended') return 'suspended';
  if (error?.hint === 'handle_needed') return 'handleNeeded';
  if (error?.hint === 'rate_limited') return 'rateLimited';
  return null;
}
