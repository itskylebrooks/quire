'use client';

import { Globe, ImageIcon, Lock } from 'lucide-react';
import {
  LazyMotion,
  type TargetAndTransition,
  type Transition,
  m,
  useInView,
  useReducedMotion,
} from 'motion/react';
import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** The animation features, shared with the bar on phones (features/shell/motion-features.ts). */
const loadFeatures = () => import('@features/shell/motion-features').then((mod) => mod.default);

const CARD = 200; // Card width, px.
const SPREAD = 100; // How far each card moves out when fanned, side by side.
const SPRING: Transition = { type: 'spring', damping: 20, stiffness: 220, mass: 0.9 };
const INSTANT: Transition = { duration: 0 };
/** The nudge while it waits: the top card leans aside and settles back, once. */
const NUDGE: Transition = {
  duration: 1.1,
  ease: 'easeInOut',
  times: [0, 0.4, 1],
  delay: 0.3,
};
/** How long the stack waits in view before fanning apart: just after the nudge. */
const OPEN_AFTER_MS = 1800;

type Pose = { x: number; y: number; rotate: number };

/**
 * Beside the About page's headline: a post for everyone lying on top of one for friends, slightly
 * askew, each a small preview and its title (the words are in "Two sides of you" below, so this
 * is a picture to play with; screen readers skip it). The stack fans apart on its own, left and
 * right (overlapping a little where it's narrow), a few seconds after it comes into view, once
 * the top card has nudged aside once to show it moves, so both sides are read; it never pushes the page. Tapping
 * stacks it and fans it again, and what the reader chose stays. Under "reduce motion" it opens at
 * once, and every change is instant.
 */
export function TwoSides() {
  const t = useTranslations('About');
  const prefersStill = useReducedMotion();
  // Read once the page is running: the server can't know it, and the first render must match the
  // server's (or the button would keep saying "Spread" over open cards).
  const [still, setStill] = useState(false);
  useEffect(() => setStill(!!prefersStill), [prefersStill]);
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const [spread, setSpread] = useState(SPREAD);
  const [card, setCard] = useState(CARD);
  const [height, setHeight] = useState(240);
  const front = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);

  // Always left and right: as far apart as the room allows, overlapping a little where it's
  // narrow (a phone). The page around never moves.
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const update = () => {
      // Narrower cards where it's tight, so they only just overlap.
      const width = Math.min(CARD, Math.floor(box.offsetWidth / 2 + 4));
      setCard(width);
      setSpread(Math.max(48, Math.min(SPREAD, (box.offsetWidth - width) / 2 - 4)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  // Room for the taller card (the text runs longer in some languages).
  useLayoutEffect(() => {
    const cards = [front.current, back.current].filter(Boolean) as HTMLElement[];
    const measure = () => setHeight(Math.max(...cards.map((card) => card.offsetHeight)));
    measure();
    const observer = new ResizeObserver(measure);
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, []);

  // Once in view, the stack opens by itself, once (with no movement to watch, at once). A tap
  // before then is the reader's choice.
  useEffect(() => {
    if (touched) return;
    if (still) {
      setOpen(true);
      return;
    }
    if (!seen) return;
    const timer = setTimeout(() => setOpen(true), OPEN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [seen, touched, still]);

  const fanned = open;
  const poses: Record<'front' | 'back', { closed: Pose; open: Pose }> = {
    front: {
      closed: { x: 6, y: 6, rotate: 2 },
      open: { x: spread, y: 10, rotate: 5 },
    },
    back: {
      closed: { x: -6, y: -4, rotate: -3 },
      open: { x: -spread, y: -6, rotate: -6 },
    },
  };
  // While it waits to open: one nudge, so it reads as something that moves.
  const waiting = seen && !touched && !still && !open;
  const motionFor = (card: 'front' | 'back'): TargetAndTransition => {
    const pose = fanned ? poses[card].open : poses[card].closed;
    if (!waiting) return { ...pose, transition: still ? INSTANT : SPRING };
    const sign = card === 'front' ? 1 : -1;
    return {
      x: [pose.x, pose.x + sign * 26, pose.x],
      rotate: [pose.rotate, pose.rotate + sign * 4, pose.rotate],
      y: pose.y,
      transition: NUDGE,
    };
  };
  const toggle = () => {
    setTouched(true);
    setOpen((value) => !value);
  };

  const cardClass =
    'absolute left-1/2 top-1/2 rounded-2xl border border-line bg-canvas p-5 shadow-[0_8px_30px_rgb(0_0_0/0.12)]';
  const place = { width: card, marginLeft: -card / 2, marginTop: -height / 2 };
  const boxHeight = height + 40;

  return (
    <LazyMotion features={loadFeatures} strict>
      <m.div
        ref={ref}
        className="relative w-full"
        initial={false}
        animate={{ height: boxHeight }}
        transition={still ? INSTANT : SPRING}
      >
        {/* Friends: underneath, as private things are. */}
        <m.div
          ref={back}
          aria-hidden
          className={cardClass}
          style={place}
          initial={poses.back.closed}
          animate={motionFor('back')}
        >
          {/* Faded while it lies underneath, so only its edge shows; clear once fanned. */}
          <m.div
            initial={false}
            animate={{ opacity: fanned ? 1 : 0.25 }}
            transition={still ? INSTANT : { duration: 0.35 }}
          >
            <div className="relative flex h-16 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <ImageIcon size={22} aria-hidden />
              <Lock size={14} className="absolute right-2 top-2" aria-hidden />
            </div>
            <p className="mt-3 text-[15px] font-bold">{t('sides.friends.title')}</p>
          </m.div>
        </m.div>
        {/* Everyone: on top. */}
        <m.div
          ref={front}
          aria-hidden
          className={cardClass}
          style={place}
          initial={poses.front.closed}
          animate={motionFor('front')}
        >
          <div className="space-y-2 pt-1" aria-hidden>
            <div className="flex items-center justify-between">
              <div className="h-2.5 w-2/3 rounded-full bg-ink/70" />
              <Globe size={14} className="text-muted" />
            </div>
            <div className="h-1.5 w-full rounded-full bg-line" />
            <div className="h-1.5 w-11/12 rounded-full bg-line" />
            <div className="h-1.5 w-3/5 rounded-full bg-line" />
          </div>
          <p className="mt-3 text-[15px] font-bold">{t('sides.everyone.title')}</p>
        </m.div>
        {/* The whole stack is the control. */}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={fanned}
          aria-label={fanned ? t('sides.stack') : t('sides.spread')}
          className="absolute inset-0 z-10 cursor-pointer rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </m.div>
    </LazyMotion>
  );
}
