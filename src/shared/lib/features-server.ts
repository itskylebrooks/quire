import 'server-only';

import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import {
  FEATURE_COOKIE,
  type Feature,
  type Features,
  applyFeatureCookie,
  envFeatures,
} from './features';

/**
 * What's switched on for this request. Tests can switch features for one browser with a cookie,
 * but only where the server was started with FEATURES_FROM_COOKIE=1 (local development and the
 * test runs; never production), so the end-to-end tests of hidden features keep running.
 */
export const features = cache(async (): Promise<Features> => {
  const base = envFeatures();
  if (process.env.FEATURES_FROM_COOKIE !== '1') return base;
  return applyFeatureCookie(base, (await cookies()).get(FEATURE_COOKIE)?.value);
});

export async function feature(name: Feature): Promise<boolean> {
  return (await features())[name];
}

/** A hidden feature's page doesn't exist. */
export async function requireFeature(name: Feature): Promise<void> {
  if (!(await feature(name))) notFound();
}
