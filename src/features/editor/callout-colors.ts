/** Callout backgrounds, as theme-aware CSS classes defined in globals.css. Gray is the default. */
export const CALLOUT_COLORS = [
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'navy',
  'purple',
  'pink',
] as const;

export type CalloutColor = (typeof CALLOUT_COLORS)[number];

export const DEFAULT_CALLOUT_COLOR: CalloutColor = 'gray';

export const isCalloutColor = (value: unknown): value is CalloutColor =>
  typeof value === 'string' && (CALLOUT_COLORS as readonly string[]).includes(value);
