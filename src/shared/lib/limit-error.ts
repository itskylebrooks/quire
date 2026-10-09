/**
 * The database's refusals that apply everywhere: a suspended account, or doing something faster
 * than a person reasonably would. An Errors message key, or null for any other error.
 */
export function limitError(
  error: { hint?: string } | null | undefined,
): 'suspended' | 'rateLimited' | null {
  if (error?.hint === 'suspended') return 'suspended';
  if (error?.hint === 'rate_limited') return 'rateLimited';
  return null;
}
