import { domAnimation } from 'motion/react';

/**
 * The animation features for `LazyMotion`, in a chunk of their own: pages load them only once
 * something that animates with springs (the bar along the bottom on phones) is on screen, and
 * desktop pages, where that bar is hidden, never do.
 */
export default domAnimation;
