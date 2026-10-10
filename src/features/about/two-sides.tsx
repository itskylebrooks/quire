'use client';

import { Globe, ImageIcon, Lock } from 'lucide-react';
import {
  LazyMotion,
  type TargetAndTransition,
  type Transition,
  domAnimation,
  m,
  useInView,
  useReducedMotion,
} from 'motion/react';
import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const CARD = 264; // Card width, px.
const SPREAD = 150; // How far each card moves out when fanned, side by side.
const SPRING: Transition = { type: 'spring', damping: 20, stiffness: 220, mass: 0.9 };

type Pose = { x: number; y: number; rotate: number };

/**
 * "Two sides of you" on the About page: a post for everyone lying on top of one for friends,
 * slightly askew. Tapping fans them apart (side by side, or one above the other on a phone);
 * tapping again stacks them. So it reads as something to touch, the stack peeks apart when it
 * scrolls into view and then, every few seconds, the top card nudges aside and settles back,
 * until the first tap. Under "reduce motion" it starts fanned and stays still.
 */
export function TwoSides() {
  const t = useTranslations('About');
  const still = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [height, setHeight] = useState(240);
  const front = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 639px)');
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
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

  const fanned = open || !!still;
  // On a phone they fan one above the other, each moving half a card (and a little) away.
  const lift = Math.round(height / 2 + 12);
  const poses: Record<'front' | 'back', { closed: Pose; open: Pose }> = {
    front: {
      closed: { x: 6, y: 6, rotate: 2 },
      open: narrow ? { x: 8, y: lift, rotate: 2 } : { x: SPREAD, y: 10, rotate: 5 },
    },
    back: {
      closed: { x: -6, y: -4, rotate: -3 },
      open: narrow ? { x: -8, y: -lift, rotate: -3 } : { x: -SPREAD, y: -6, rotate: -6 },
    },
  };
  // Until the first tap: a peek when it comes into view, then a nudge now and then.
  const hinting = seen && !touched && !still;
  const motionFor = (card: 'front' | 'back'): TargetAndTransition => {
    const pose = fanned ? poses[card].open : poses[card].closed;
    if (!hinting || fanned) return { ...pose, transition: SPRING };
    const sign = card === 'front' ? 1 : -1;
    const nudge = { x: pose.x + sign * 26, rotate: pose.rotate + sign * 4 };
    return {
      x: [pose.x, nudge.x, pose.x],
      rotate: [pose.rotate, nudge.rotate, pose.rotate],
      y: pose.y,
      transition: {
        duration: 1.3,
        ease: 'easeInOut',
        times: [0, 0.4, 1],
        repeat: Infinity,
        repeatDelay: 2.4,
        delay: 0.3,
      },
    };
  };
  const toggle = () => {
    setTouched(true);
    setOpen((value) => !value);
  };

  const cardClass =
    'absolute left-1/2 top-1/2 rounded-2xl border border-line bg-canvas p-5 shadow-[0_8px_30px_rgb(0_0_0/0.12)]';
  const place = { width: CARD, marginLeft: -CARD / 2, marginTop: -height / 2 };
  const boxHeight = height + 40 + (fanned && narrow ? lift * 2 : 0);

  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        ref={ref}
        className="relative mx-auto mt-8 max-w-[600px]"
        initial={false}
        animate={{ height: boxHeight }}
        transition={still ? { duration: 0 } : SPRING}
      >
        {/* Friends: underneath, as private things are. */}
        <m.div
          ref={back}
          className={cardClass}
          style={place}
          initial={poses.back.closed}
          animate={motionFor('back')}
        >
          {/* Faded while it lies underneath, so only its edge shows; clear once fanned. */}
          <m.div
            initial={false}
            animate={{ opacity: fanned ? 1 : 0.25 }}
            transition={still ? { duration: 0 } : { duration: 0.35 }}
          >
            <div className="relative flex h-16 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <ImageIcon size={22} aria-hidden />
              <Lock size={14} className="absolute right-2 top-2" aria-hidden />
            </div>
            <h3 className="mt-4 text-lg font-bold">{t('sides.friends.title')}</h3>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
              {t('sides.friends.text')}
            </p>
          </m.div>
        </m.div>
        {/* Everyone: on top. */}
        <m.div
          ref={front}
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
          <h3 className="mt-4 text-lg font-bold">{t('sides.everyone.title')}</h3>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
            {t('sides.everyone.text')}
          </p>
        </m.div>
        {/* The whole stack is the control; the cards above stay plain text for screen readers. */}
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
