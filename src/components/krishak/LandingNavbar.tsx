import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Wordmark } from './Logo';
import { ShinyButton } from './ShinyButton';
import { PWAInstallButton } from '../PWAInstallButton';
import { landingCopy, type LandLang } from './landingCopy';

export function LangToggle({ language, onToggle }: { language: LandLang; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label="Switch language / भाषा बदलें"
      data-testid="landing-lang-toggle"
      className="relative grid h-9 grid-cols-2 items-center rounded-full bg-forest-deep/8 p-1 text-xs font-bold text-forest-deep"
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
        className={`absolute inset-y-1 w-[calc(50%-4px)] rounded-full bg-background shadow-soft ${
          language === 'en' ? 'left-1' : 'right-1'
        }`}
      />
      <span className="relative px-2.5">EN</span>
      <span className="relative px-2.5">हि</span>
    </button>
  );
}

export function LandingNavbar({
  language,
  onToggleLanguage,
  onLogin,
  onSignup,
}: {
  language: LandLang;
  onToggleLanguage: () => void;
  onLogin: () => void;
  onSignup: () => void;
}) {
  const t = landingCopy[language];
  const { scrollY } = useScroll();
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  useMotionValueEvent(scrollY, 'change', (v) => setCompact(v > 70));
  const links = [
    { href: '#top', label: t.home },
    { href: '#about', label: t.about },
    { href: '#features', label: t.features },
    { href: '#modules', label: t.modules },
  ];

  return (
    <header className="fixed inset-x-0 top-4 z-50 flex justify-center px-3">
      <motion.nav
        animate={{ maxWidth: compact ? 860 : 1040, paddingTop: compact ? 6 : 9, paddingBottom: compact ? 6 : 9 }}
        transition={{ type: 'spring', stiffness: 210, damping: 26 }}
        className="glass-nav flex w-full items-center justify-between rounded-full pl-3 pr-2"
      >
        <a href="#top" aria-label="KRISHAK home">
          <Wordmark />
        </a>
        <div className="hidden items-center gap-7 text-sm font-semibold text-forest-deep md:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="transition-colors hover:text-emerald">
              {l.label}
            </a>
          ))}
        </div>
        <div className="hidden items-center gap-2 md:flex">
          <PWAInstallButton language={language} />
          <LangToggle language={language} onToggle={onToggleLanguage} />
          <button
            type="button"
            onClick={onLogin}
            className="px-3 text-sm font-semibold text-forest-deep hover:text-emerald"
          >
            {t.login}
          </button>
          <ShinyButton size="sm" arrow={false} onClick={onSignup}>
            {t.start}
          </ShinyButton>
        </div>
        <button
          type="button"
          className="grid size-10 place-items-center rounded-full text-forest-deep md:hidden"
          onClick={() => setOpen(!open)}
          aria-label="Menu"
          aria-expanded={open}
        >
          {open ? <X /> : <Menu />}
        </button>
      </motion.nav>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ clipPath: 'inset(0 0 100% 0 round 28px)', y: -10 }}
            animate={{ clipPath: 'inset(0 0 0% 0 round 28px)', y: 0 }}
            exit={{ clipPath: 'inset(0 0 100% 0 round 28px)', y: -10 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            className="glass-nav absolute inset-x-3 top-17 flex flex-col gap-1 rounded-[28px] p-4 md:hidden"
          >
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="rounded-2xl px-4 py-3 text-base font-semibold text-forest-deep"
              >
                {l.label}
              </a>
            ))}
            <div className="mt-2 flex items-center justify-between gap-2 px-2">
              <LangToggle language={language} onToggle={onToggleLanguage} />
              <button type="button" onClick={onLogin} className="font-semibold text-forest-deep">
                {t.login}
              </button>
              <ShinyButton size="sm" arrow={false} onClick={onSignup}>
                {t.start}
              </ShinyButton>
            </div>
            <div className="mt-2 px-2">
              <PWAInstallButton language={language} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
