/* ==========================================================================
   PHASE 3 — PREMIUM ANIMATED SPLASH SCREEN
   Shown only when the installed application (or the /app route) launches.
   The sequence mirrors the spec: ivory background → ambient lime/emerald light
   → logo spring-scale → metallic golden shine → KRISHAK → कृषक → tagline →
   loading indicator → transition into the app.
   No fake loading percentage: it is driven by real initialization state.
   ========================================================================== */
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RotateCw } from 'lucide-react';

export interface AppSplashProps {
  language: 'en' | 'hi';
  /** Real initialization label, e.g. "Restoring your session…". */
  statusEn?: string | null;
  statusHi?: string | null;
  /** Shown only when initialization is taking unusually long. */
  onRetry?: () => void;
}

export function AppSplash({ language, statusEn, statusHi, onRetry }: AppSplashProps) {
  const reduced = useReducedMotion();
  const tagline = 'Grow smarter. Live better.';
  const status = language === 'hi' ? statusHi : statusEn;

  // The status/recovery block only appears if initialization genuinely lags.
  const [showStatus, setShowStatus] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShowStatus(true), 2600);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <motion.div
      data-testid="app-splash"
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden bg-white"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.34, ease: 'easeOut' }}
      aria-label={language === 'hi' ? 'कृषक लोड हो रहा है' : 'KRISHAK is loading'}
      role="status"
      aria-live="polite"
    >
      {/* Ambient lime + emerald lighting that drifts subtly */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -top-24 -left-24 size-[26rem] rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle at 30% 30%, rgba(166,227,38,0.34), transparent 68%)' }}
        animate={reduced ? undefined : { x: [0, 26, 0], y: [0, 18, 0], scale: [1, 1.08, 1] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -bottom-28 -right-20 size-[24rem] rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle at 60% 60%, rgba(16,61,45,0.22), transparent 70%)' }}
        animate={reduced ? undefined : { x: [0, -22, 0], y: [0, -16, 0], scale: [1, 1.06, 1] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
      />

      <div className="relative flex flex-col items-center px-8">
        {/* Logo with a metallic golden shine sweeping across it */}
        <motion.div
          className="relative"
          initial={reduced ? { opacity: 1 } : { scale: 0.72, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={
            reduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 190, damping: 16, delay: 0.08 }
          }
        >
          <div className="relative overflow-hidden rounded-[26px]">
            <img
              src="/krishak-mark.svg"
              alt=""
              width={132}
              height={132}
              draggable={false}
              className="size-[132px] object-contain"
            />
            {/* Golden shine sweep */}
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 w-1/2"
              style={{
                background:
                  'linear-gradient(105deg, transparent 0%, rgba(255,244,206,0) 32%, rgba(255,244,206,0.85) 50%, rgba(212,175,55,0.55) 58%, transparent 78%)',
                mixBlendMode: 'screen',
              }}
              initial={{ x: '-160%' }}
              animate={reduced ? undefined : { x: ['-160%', '260%'] }}
              transition={{ duration: 1.15, repeat: Infinity, repeatDelay: 2.6, ease: 'easeInOut', delay: 0.5 }}
            />
          </div>
        </motion.div>

        {/* Brand typography */}
        <motion.h1
          className="mt-7 text-[2.15rem] font-extrabold leading-none tracking-[-0.02em]"
          style={{ fontFamily: 'var(--kr-font-display)', color: 'var(--kr-brand-forest, #103D2D)' }}
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.4 }}
        >
          KRISHAK
        </motion.h1>
        <motion.p
          className="mt-1.5 text-lg font-semibold"
          style={{ fontFamily: 'var(--kr-font-body)', color: 'var(--kr-deep-emerald)' }}
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.55 }}
        >
          कृषक
        </motion.p>
        <motion.p
          className="mt-3 text-center text-sm font-medium"
          style={{ color: 'var(--kr-app-text-secondary, #647168)' }}
          initial={reduced ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.72 }}
        >
          {tagline}
        </motion.p>

        {/* Minimal animated loading indicator */}
        <motion.div
          className="mt-8 flex items-center gap-1.5"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.85 }}
          aria-hidden
        >
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="size-2 rounded-full"
              style={{ background: 'var(--kr-accent-lime, #A6E326)' }}
              animate={reduced ? undefined : { scale: [1, 1.5, 1], opacity: [0.45, 1, 0.45] }}
              transition={{ duration: 1.05, repeat: Infinity, ease: 'easeInOut', delay: i * 0.16 }}
            />
          ))}
        </motion.div>
      </div>

      {/* Meaningful status + recovery only if initialization genuinely lags */}
      <AnimatePresence>
        {showStatus && onRetry && (
          <motion.div
            className="absolute inset-x-0 bottom-14 flex flex-col items-center gap-3 px-8"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <p
              className="text-center text-xs font-medium"
              style={{ color: 'var(--kr-app-text-secondary, #647168)' }}
            >
              {status ||
                (language === 'hi'
                  ? 'शुरुआती डेटा लोड हो रहा है…'
                  : 'Still preparing your farm data…')}
            </p>
            <button
              type="button"
              onClick={onRetry}
              data-testid="splash-retry"
              className="inline-flex min-h-11 items-center gap-2 rounded-2xl px-5 text-sm font-bold text-white"
              style={{ background: 'var(--kr-brand-forest, #103D2D)' }}
            >
              <RotateCw className="size-4" />
              {language === 'hi' ? 'दोबारा कोशिश करें' : 'Retry'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
