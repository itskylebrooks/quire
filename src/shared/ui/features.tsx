'use client';

import { type ReactNode, createContext, useContext } from 'react';

import type { Feature, Features } from '@shared/lib/features';

const FeaturesContext = createContext<Features | null>(null);

/** Hands what's switched on (decided on the server, @shared/lib/features-server) to the page. */
export function FeaturesProvider({ value, children }: { value: Features; children: ReactNode }) {
  return <FeaturesContext.Provider value={value}>{children}</FeaturesContext.Provider>;
}

/** Whether a feature is on; off when no provider says otherwise. */
export function useFeature(name: Feature): boolean {
  return useContext(FeaturesContext)?.[name] ?? false;
}

/** Shows its children only while the feature is on: usable from server components too. */
export function IfFeature({ name, children }: { name: Feature; children: ReactNode }) {
  return useFeature(name) ? children : null;
}
