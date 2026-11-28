import { motion, useScroll, useTransform } from 'motion/react';
import type { ReactNode } from 'react';
import { LANDSCAPE } from './assets';
import { Clouds } from './Clouds';
import { Wordmark } from './Logo';
import { LangToggle } from './LandingNavbar';
import { landingCopy, type LandLang } from './landingCopy';

/**
 * Split cinematic auth shell: parallax farmland hero on the left, clipped open
 * with a spring, and the form column on the right with a playful rotate-in.
 */
export function AuthLayout({
  language,
  onToggleLanguage,
  onBackHome,
  children,
}: {
  language: LandLang;
  onToggleLanguage: () => void;
  onBackHome: () => void;
  children: ReactNode;
}) {
  const t = landingCopy[language];
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 500], [0, 80]);
  return (
    <div className="min-h-screen bg-ivory lg:grid lg:grid-cols-[55fr_45fr]">
      <motion.aside
        initial={{ clipPath: 'inset(0 100% 0 0 round 0px)' }}
        animate={{ clipPath: 'inset(0 0% 0 0 round 0px)' }}
        transition={{ type: 'spring', stiffness: 70, damping: 20 }}
        className="relative h-[38vh] min-h-72 overflow-hidden lg:sticky lg:top-0 lg:h-screen"
      >
        <motion.img
          style={{ y, scale: 1.12 }}
          src={LANDSCAPE}
          alt="Green Indian farmland below mountains"
          className="absolute inset-0 size-full object-cover"
        />
        <Clouds compact />
        <button
          type="button"
          onClick={onBackHome}
          className="absolute left-5 top-5 z-10 rounded-full glass-nav px-3 py-2 lg:left-8 lg:top-8"
          aria-label={t.backHome}
        >
          <Wordmark />
        </button>
        <motion.h1
          initial={{ y: 60, clipPath: 'inset(0 0 100% 0)' }}
          animate={{ y: 0, clipPath: 'inset(0 0 0% 0)' }}
          transition={{ delay: 0.35, type: 'spring', stiffness: 90, damping: 18 }}
          className="text-shadow-hero absolute inset-x-6 top-[42%] z-10 max-w-xl text-3xl font-semibold leading-[1.05] tracking-[-0.045em] text-on-image sm:text-5xl lg:inset-x-12 lg:top-[30%] lg:text-6xl"
        >
          {t.authTitle}
        </motion.h1>
      </motion.aside>
      <main className="relative -mt-8 flex min-h-[62vh] flex-col rounded-t-[32px] bg-ivory px-5 pb-10 pt-6 sm:px-10 lg:mt-0 lg:min-h-screen lg:rounded-none lg:px-16">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            className="text-sm font-semibold text-muted-foreground hover:text-emerald"
          >
            ← {t.backHome}
          </button>
          <LangToggle language={language} onToggle={onToggleLanguage} />
        </div>
        <motion.div
          initial={{ x: 70, rotateY: -8, opacity: 0 }}
          animate={{ x: 0, rotateY: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 120, damping: 20, delay: 0.1 }}
          className="mx-auto my-auto w-full max-w-md py-10"
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}

type FieldProps = {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | undefined;
  autoComplete?: string;
  trailing?: ReactNode;
};

export function FloatingField({
  id,
  label,
  type = 'text',
  value,
  onChange,
  error,
  autoComplete,
  trailing,
}: FieldProps) {
  return (
    <div>
      <div
        className={`relative rounded-2xl border bg-background transition-all focus-within:border-emerald focus-within:shadow-[0_0_0_4px_oklch(0.53_0.13_150/0.12)] ${
          error ? 'border-destructive' : 'border-input'
        }`}
      >
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder=" "
          autoComplete={autoComplete}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          className="peer h-15 w-full rounded-2xl bg-transparent px-4 pb-2 pt-6 text-base text-foreground outline-none"
        />
        <label
          htmlFor={id}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-muted-foreground transition-all peer-focus:top-4 peer-focus:text-xs peer-focus:text-emerald peer-[:not(:placeholder-shown)]:top-4 peer-[:not(:placeholder-shown)]:text-xs"
        >
          {label}
        </label>
        {trailing && <div className="absolute right-2 top-1/2 -translate-y-1/2">{trailing}</div>}
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-1.5 px-1 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function SubmitButton({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  return (
    <motion.button
      whileHover={{ scale: 1.015 }}
      whileTap={{ scale: 0.97 }}
      type="submit"
      disabled={disabled}
      className="shiny-primary h-14 w-full rounded-full text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60"
    >
      {children}
    </motion.button>
  );
}
