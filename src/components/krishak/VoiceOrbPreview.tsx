import { AnimatePresence, motion } from 'motion/react';
import { Mic, X } from 'lucide-react';
import { useState } from 'react';
import { ShinyButton } from './ShinyButton';
import { landingCopy, type LandLang } from './landingCopy';

/**
 * The reference's animated orbs — liquid emerald sphere, spinning conic halo,
 * glossy highlight and a slow breathing pulse. On the public surface this is a
 * preview that leads into the real authenticated KRISHAK assistant; it never
 * fakes an AI response.
 */
export function VoiceOrbPreview({ language, onStart }: { language: LandLang; onStart: () => void }) {
  const t = landingCopy[language];
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={t.orbTitle}
            initial={{ opacity: 0, scale: 0.6, y: 30, rotateX: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotateX: 0 }}
            exit={{ opacity: 0, scale: 0.7, y: 20 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            style={{ transformOrigin: 'bottom right' }}
            className="glass-nav w-[min(320px,calc(100vw-40px))] rounded-[28px] p-6"
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t.close}
              className="absolute right-4 top-4 text-muted-foreground"
            >
              <X className="size-4" />
            </button>
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-emerald">
              <Mic className="size-3.5" />
              {t.features}
            </span>
            <h3 className="mt-2 text-xl font-semibold tracking-tight text-forest-deep">{t.orbTitle}</h3>
            <p className="mb-5 mt-2 text-sm leading-relaxed text-muted-foreground">{t.orbBody}</p>
            <ShinyButton size="sm" onClick={onStart}>
              {t.start}
            </ShinyButton>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.button
        type="button"
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.92 }}
        onClick={() => setOpen(!open)}
        aria-label={t.orbTitle}
        aria-expanded={open}
        className="breathe relative size-16 overflow-hidden rounded-full shadow-card"
      >
        <span className="orb-spin absolute -inset-3 bg-orb" />
        <span className="orb-spin absolute inset-2 rounded-full bg-[conic-gradient(from_90deg,transparent,var(--lime),transparent,var(--emerald),transparent)] opacity-70 blur-sm [animation-direction:reverse]" />
        <span className="absolute inset-0 rounded-full shadow-[inset_0_2px_10px_oklch(1_0_0/0.75),inset_0_-8px_16px_oklch(0.2_0.05_162/0.5)]" />
        <span className="absolute left-3 top-2 h-4 w-7 rounded-full bg-on-image/45 blur-[2px]" />
      </motion.button>
    </div>
  );
}
