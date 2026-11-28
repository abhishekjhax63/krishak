import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Globe, Sparkles } from 'lucide-react';
import { KrishakLogo } from './KrishakLogo';

interface OnboardingCarouselProps {
  language: 'en' | 'hi';
  onToggleLanguage: () => void;
  onComplete: (mode: 'auth' | 'demo') => void;
}

const SLIDES = [
  {
    key: 'slide1',
    image: '/src/assets/images/onboarding_paddy_field_1795356357861.jpg',
    titleKey: 'onboarding.slide1Title',
    descKey: 'onboarding.slide1Desc',
    accentEn: 'Geospatial & Live Weather',
    accentHi: 'भू-मानचित्रण और लाइव मौसम',
  },
  {
    key: 'slide2',
    image: '/src/assets/images/hero_wheat_harvest_1795356356720.jpg',
    titleKey: 'onboarding.slide2Title',
    descKey: 'onboarding.slide2Desc',
    accentEn: 'Deterministic Risk Shield',
    accentHi: 'निर्णायक फसल जोखिम शील्ड',
  },
  {
    key: 'slide3',
    image: '/src/assets/images/crop_care_leaf_1795356357375.jpg',
    titleKey: 'onboarding.slide3Title',
    descKey: 'onboarding.slide3Desc',
    accentEn: 'Bilingual Voice & Offline PWA',
    accentHi: 'द्विभाषी वॉयस और ऑफ़लाइन PWA',
  },
];

export const OnboardingCarousel: React.FC<OnboardingCarouselProps> = ({
  language,
  onToggleLanguage,
  onComplete,
}) => {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const current = SLIDES[index];

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#103c2d] text-[#f5f7f2] flex flex-col justify-between">
      {/* Background cinematic image with smooth crossfade */}
      <AnimatePresence mode="wait">
        <motion.div
          key={current.key}
          initial={{ opacity: 0.4, scale: 1.03 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0.4 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0 z-0"
        >
          <img
            src={current.image}
            alt={t(current.titleKey)}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#103c2d] via-[#103c2d]/65 to-[#103c2d]/35" />
        </motion.div>
      </AnimatePresence>

      {/* Top Controls */}
      <header className="relative z-10 flex items-center justify-between px-5 pt-5 sm:px-10 sm:pt-8 max-w-7xl mx-auto w-full">
        <div className="flex items-center gap-3">
          <KrishakLogo size={42} />
          <span className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
            KRISHAK · कृषक
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur-md border border-white/25 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25 transition-colors min-h-[44px] whitespace-nowrap"
          >
            <Globe className="w-4 h-4 text-[#c7f17b]" />
            {language === 'hi' ? 'English' : 'हिन्दी'}
          </button>
          <button
            type="button"
            onClick={() => onComplete('auth')}
            className="rounded-full px-4 py-2 text-xs font-semibold text-white/90 hover:text-white hover:bg-white/10 transition-colors min-h-[44px] whitespace-nowrap"
          >
            {t('onboarding.skip')}
          </button>
        </div>
      </header>

      {/* Center / Bottom Hero Card */}
      <main className="relative z-10 max-w-7xl mx-auto w-full px-5 pb-10 pt-16 sm:px-10 sm:pb-14">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#c7f17b] uppercase mb-3">
            {language === 'hi' ? current.accentHi : current.accentEn} · {t('tagline')}
          </p>

          <AnimatePresence mode="wait">
            <motion.div
              key={current.key}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
                {t(current.titleKey)}
              </h1>
              <p className="mt-4 text-base sm:text-lg text-[#f5f7f2]/90 leading-relaxed max-w-xl">
                {t(current.descKey)}
              </p>
            </motion.div>
          </AnimatePresence>

          {/* Progress Dots */}
          <div className="mt-8 flex items-center gap-2.5" role="tablist" aria-label="Onboarding slides">
            {SLIDES.map((s, i) => (
              <button
                key={s.key}
                type="button"
                aria-label={`Slide ${i + 1}`}
                aria-selected={i === index}
                onClick={() => setIndex(i)}
                className={`h-2.5 rounded-full transition-all min-w-[20px] ${
                  i === index ? 'w-10 bg-[#c7f17b]' : 'w-2.5 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>

          {/* Glassy CTAs */}
          <div className="mt-8 flex flex-wrap items-center gap-4">
            {index < SLIDES.length - 1 ? (
              <button
                type="button"
                onClick={() => setIndex((prev) => prev + 1)}
                className="btn-shine inline-flex items-center gap-2.5 rounded-2xl bg-[#c7f17b] px-7 py-3.5 text-sm font-bold text-[#103c2d] shadow-lg hover:bg-[#dcefc0] transition-colors min-h-[48px]"
              >
                {t('onboarding.next')}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onComplete('auth')}
                className="btn-shine inline-flex items-center gap-2.5 rounded-2xl bg-[#c7f17b] px-7 py-3.5 text-sm font-bold text-[#103c2d] shadow-lg hover:bg-[#dcefc0] transition-colors min-h-[48px]"
              >
                {t('onboarding.getStarted')}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onComplete('demo')}
              className="inline-flex items-center gap-2 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/25 transition-colors min-h-[48px]"
            >
              <Sparkles className="w-4 h-4 text-[#c08b57]" />
              {t('onboarding.demoAction')}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
