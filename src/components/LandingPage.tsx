import { motion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useRef } from 'react';
import {
  CLOUD,
  CROP,
  FEAT_DISASTER,
  FEAT_FIND,
  FEAT_FINANCE,
  FEAT_MARKET,
  FEAT_SOIL,
  FEAT_VOICE,
  IMG_CINEMATIC,
  IMG_CROP_LEAF,
  IMG_DIGITAL_TWIN,
  IMG_PADDY,
  IMG_WHEAT,
  LAND,
  LANDSCAPE,
  WEATHER,
} from './krishak/assets';
import { CardCarousel, type CarouselCard } from './krishak/CardCarousel';
import { LandingNavbar } from './krishak/LandingNavbar';
import { Wordmark } from './krishak/Logo';
import { ShinyButton } from './krishak/ShinyButton';
import { VoiceOrbPreview } from './krishak/VoiceOrbPreview';
import { landingCopy, type LandLang } from './krishak/landingCopy';

// Distant sky clouds for the cinematic hero. Only small, faint clouds tucked
// near the mountain horizon (top ~15-20%) are kept, so the landscape and the
// headline band stay completely clear. All foreground cloud layers now live on
// the hero → section-2 boundary and are driven purely by scroll (see
// CloudTransition below) — nothing drifts across the middle of the hero.
const heroClouds = [
  { id: 'far-l', cls: 'left-[5%] top-[14%] w-[20%] max-w-[190px]', drift: '52s', opacity: 0.4, blur: 'blur(2px) brightness(0.98)' },
  { id: 'far-r', cls: 'right-[8%] top-[18%] w-[16%] max-w-[150px]', drift: '58s', opacity: 0.36, blur: 'blur(2px) brightness(0.98)', flip: true },
];

function Hero({ language }: { language: LandLang }) {
  const t = landingCopy[language];
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const sky = useTransform(p, [0, 1], ['0%', '-8%']);
  const fields = useTransform(p, [0, 1], ['0%', '-22%']);
  const text = useTransform(p, [0, 1], ['0%', '-70%']);
  const cloudFar = useTransform(p, [0, 1], ['0%', '-25%']);

  return (
    <section ref={ref} id="top" className="relative h-[150vh]">
      <div className="sticky top-0 h-screen overflow-hidden">
        <motion.img
          style={{ y: sky, scale: 1.18 }}
          src={LANDSCAPE}
          alt=""
          className="absolute inset-0 size-full object-cover object-top [mask-image:linear-gradient(to_bottom,black_60%,transparent_75%)]"
        />
        <motion.img
          style={{ y: fields, scale: 1.18 }}
          src={LANDSCAPE}
          alt="Lush green terraced Indian farmland with mountains under a blue sky"
          className="absolute inset-0 size-full object-cover object-top [mask-image:linear-gradient(to_bottom,transparent_55%,black_68%)]"
        />
        {/* Bottom haze: melts the very base of the landscape into the page
            background so the hero's lower edge is already white wherever the
            next section slides over it. This is what removes the hard cut at
            the source, independent of scroll position. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[18vh] bg-gradient-to-t from-background via-background/55 to-transparent" />
        <motion.div style={{ y: text }} className="absolute inset-x-0 top-[30%] z-40 px-5 text-center sm:top-[31%]">
          <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[150%] w-[min(900px,100%)] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,oklch(0.26_0.05_162/0.2),transparent)]" />
          <h1 className="text-shadow-hero overflow-hidden pb-[0.08em] text-[clamp(2.75rem,10vw,8.75rem)] font-semibold leading-[0.95] tracking-[-0.065em] text-on-image">
            <motion.span
              key={t.heroTitle}
              className="inline-block"
              initial={{ y: '105%', rotateX: -35 }}
              animate={{ y: 0, rotateX: 0 }}
              transition={{ type: 'spring', stiffness: 70, damping: 16, delay: 0.15 }}
            >
              {t.heroTitle}
            </motion.span>
          </h1>
          <motion.p
            initial={{ y: 26, clipPath: 'inset(0 0 100% 0)' }}
            animate={{ y: 0, clipPath: 'inset(0 0 0% 0)' }}
            transition={{ delay: 0.55, type: 'spring', stiffness: 90, damping: 18 }}
            className="text-shadow-hero mx-auto mt-[clamp(1rem,2.2vw,1.75rem)] max-w-[90vw] text-[clamp(1rem,1.6vw,1.375rem)] font-medium text-on-image"
          >
            {t.heroSub}
          </motion.p>
        </motion.div>
        {/* Small distant sky clouds only, drifting very slowly near the
            horizon. z-20 keeps them behind the headline band (z-40). */}
        <div className="pointer-events-none absolute inset-0 z-20">
          {heroClouds.map((c) => (
            <motion.div
              key={c.id}
              style={{ y: cloudFar }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1.4, ease: 'easeOut', delay: 0.1 }}
              className={`absolute ${c.cls}`}
            >
              <img
                src={CLOUD}
                alt=""
                decoding="async"
                className={`cloud-drift w-full ${c.flip ? '-scale-x-100' : ''}`}
                style={{ ['--drift' as string]: c.drift, opacity: c.opacity, filter: c.blur }}
              />
            </motion.div>
          ))}
        </div>
        <a
          href="#features"
          className="absolute bottom-8 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-forest"
        >
          <span className="flex h-10 w-6 justify-center rounded-full border-2 border-forest/40 pt-2">
            <span className="scroll-dot size-1.5 rounded-full bg-emerald" />
          </span>
          {t.scroll}
        </a>
      </div>
    </section>
  );
}

// Scroll-controlled cloud bank for the hero → section-2 boundary.
// `progress` runs 0 → 1 as the "Everything your land needs" section travels
// from the bottom of the viewport to the top. Every plane only translates UP
// (negative Y) as the user scrolls DOWN, so the bank lifts off the junction and
// reveals section 2; scrolling back up plays it in reverse. Because it is driven
// purely by scroll POSITION it freezes the instant scrolling stops — there is no
// time-based idle drift. Only `transform: translateY` is animated (GPU-friendly).
//
// Geometry: the bank is anchored at the top of the boundary wrapper and reaches
// well ABOVE it (into the landscape) and ~140–200px BELOW it (into the white
// second section), so the clouds straddle the seam left-to-right instead of
// hovering above it. The lowest plane's soft underside dissolves into the white
// background.
function CloudTransition({ progress }: { progress: MotionValue<number> }) {
  const back = useTransform(progress, [0, 1], ['6vh', '-30vh']);
  const mid = useTransform(progress, [0, 1], ['0vh', '-66vh']);
  const front = useTransform(progress, [0, 1], ['-4vh', '-108vh']);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0" aria-hidden="true">
      {/* Back plane — hazy, furthest, softest; covers the full width. */}
      <motion.div style={{ y: back }} className="absolute inset-x-0 top-0 h-0 will-change-transform">
        <img src={CLOUD} alt="" decoding="async" className="absolute left-[-14%] top-[-20vh] w-[50%] min-w-[240px] opacity-70 [filter:blur(3px)_brightness(1.01)] sm:min-w-[420px]" />
        <img src={CLOUD} alt="" decoding="async" className="absolute left-[26%] top-[-24vh] w-[46%] min-w-[230px] opacity-65 [filter:blur(3.5px)_brightness(1.01)] sm:min-w-[400px]" />
        <img src={CLOUD} alt="" decoding="async" className="absolute right-[-12%] top-[-19vh] w-[48%] min-w-[235px] -scale-x-100 opacity-70 [filter:blur(3px)_brightness(1.01)] sm:min-w-[410px]" />
      </motion.div>
      {/* Mid plane — the main bank that hides the hero / section-2 seam. */}
      <motion.div style={{ y: mid }} className="absolute inset-x-0 top-0 h-0 will-change-transform">
        <img src={CLOUD} alt="" decoding="async" className="absolute left-[-16%] top-[-13vh] w-[58%] min-w-[265px] opacity-90 sm:min-w-[500px]" />
        <img src={CLOUD} alt="" decoding="async" className="absolute left-[22%] top-[-17vh] w-[54%] min-w-[250px] opacity-88 sm:min-w-[470px]" />
        <img src={CLOUD} alt="" decoding="async" className="absolute right-[-15%] top-[-12vh] w-[56%] min-w-[260px] -scale-x-100 opacity-90 sm:min-w-[490px]" />
      </motion.div>
      {/* Front plane — nearest, fastest, lowest; its soft underside melts into
          the white of section 2 so there is never a hard bottom edge. */}
      <motion.div style={{ y: front }} className="absolute inset-x-0 top-0 h-0 will-change-transform">
        <img src={CLOUD} alt="" decoding="async" className="absolute left-[1%] top-[-7vh] w-[50%] min-w-[240px] opacity-95 sm:min-w-[430px]" />
        <img src={CLOUD} alt="" decoding="async" className="absolute right-[2%] top-[-9vh] w-[47%] min-w-[230px] -scale-x-100 opacity-95 sm:min-w-[410px]" />
      </motion.div>
      {/* Gentle feather that dissolves the lowest cloud edges into the white
          background of section 2. This is a blend aid layered ON TOP of the
          realistic clouds — not a replacement for them. */}
      <div className="absolute inset-x-0 top-[110px] h-[150px] bg-gradient-to-b from-transparent to-background md:top-[140px]" />
    </div>
  );
}

// Field outline expressed in the source plate's own pixel grid.
const FIELD = 'M350 413 L441 420 L441 543 L395 532 L345 517 L312 503 L298 484 L295 462 L305 438 L325 420 Z';
const VERTICES: [number, number][] = [
  [350, 413],
  [441, 420],
  [441, 543],
  [345, 517],
  [298, 484],
  [305, 438],
];

function FieldSelection({ p, label }: { p: MotionValue<number>; label: string }) {
  const pathLength = useTransform(p, [0.22, 0.42], [0, 1]);
  const fill = useTransform(p, [0.38, 0.48], [0, 0.16]);
  const dots = useTransform(p, [0.4, 0.46], [0, 1]);
  const scan = useTransform(p, [0.42, 0.62], [405, 548]);
  const clip = useTransform(p, [0.44, 0.52], ['inset(0 100% 0 0 round 999px)', 'inset(0 0% 0 0 round 999px)']);
  return (
    <>
      <svg viewBox="0 0 512 1024" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden="true">
        <defs>
          <clipPath id="field-clip">
            <path d={FIELD} />
          </clipPath>
          <filter id="field-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <linearGradient id="scan-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#B8F568" stopOpacity="0" />
            <stop offset="1" stopColor="#B8F568" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        <motion.path d={FIELD} fill="#B8F568" style={{ fillOpacity: fill }} />
        <g clipPath="url(#field-clip)">
          <motion.rect x="280" width="180" height="22" fill="url(#scan-grad)" style={{ y: scan }} />
        </g>
        <motion.path
          d={FIELD}
          fill="none"
          stroke="#B8F568"
          strokeWidth="5"
          strokeLinejoin="round"
          filter="url(#field-glow)"
          className="breathe"
          style={{ pathLength, opacity: 0.55 }}
        />
        <motion.path d={FIELD} fill="none" stroke="#B8F568" strokeWidth="2" strokeLinejoin="round" style={{ pathLength }} />
        {VERTICES.map(([x, y]) => (
          <motion.circle
            key={`${x}-${y}`}
            cx={x}
            cy={y}
            r="3.2"
            fill="var(--forest-deep)"
            stroke="#B8F568"
            strokeWidth="1.6"
            style={{ opacity: dots }}
          />
        ))}
      </svg>
      <motion.span
        style={{ clipPath: clip }}
        className="glass-nav absolute left-1/2 top-[30%] flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-forest-deep sm:left-[56%]"
      >
        <span className="size-2 rounded-full bg-lime shadow-[0_0_10px_var(--lime)]" />
        {label}
      </motion.span>
    </>
  );
}

function Story({
  kicker,
  title,
  body,
  img,
  flip,
  plot,
  onExplore,
  labels,
}: {
  kicker: string;
  title: string;
  body: string;
  img: string;
  flip?: boolean;
  plot?: boolean;
  onExplore: () => void;
  labels: { preview: string; exploreLand: string; selected: string; illustrative: string };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const clip = useTransform(p, [0.05, 0.36], ['inset(18% 18% 18% 18% round 48px)', 'inset(0% 0% 0% 0% round 32px)']);
  const y = useTransform(p, [0, 1], ['-6%', '6%']);
  const textY = useTransform(p, [0.1, 0.4], [90, 0]);
  return (
    <div
      ref={ref}
      className={`mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2 md:gap-16 md:py-28 lg:gap-24 ${
        flip ? 'md:[&>*:first-child]:order-2' : ''
      }`}
    >
      <div>
        <motion.div style={{ clipPath: clip }} className="relative aspect-[4/5] overflow-hidden rounded-[32px] shadow-card">
          {/* image and field overlay move together, sharing one coordinate system */}
          <motion.div style={{ y, scale: 1.14 }} className="absolute inset-0">
            <img src={img} alt="" loading="lazy" className="size-full object-cover" />
            {plot && <FieldSelection p={p} label={labels.selected} />}
          </motion.div>
        </motion.div>
        {plot && <p className="mt-3 px-2 text-xs text-muted-foreground">{labels.illustrative}</p>}
      </div>
      <motion.div style={{ y: textY }} className="md:py-10">
        <span className="text-xs font-bold uppercase tracking-[0.22em] text-emerald">{kicker}</span>
        <h2 className="mt-4 text-[clamp(2.4rem,5vw,4.6rem)] font-semibold leading-[1] tracking-[-0.055em] text-foreground">
          {title}
        </h2>
        <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">{body}</p>
        {plot ? (
          <div className="mt-9">
            <ShinyButton onClick={onExplore}>{labels.exploreLand}</ShinyButton>
          </div>
        ) : (
          <span className="mt-6 inline-block rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-forest">
            {labels.preview}
          </span>
        )}
      </motion.div>
    </div>
  );
}

// One photo per KRISHAK module, in the same order as `landingCopy.modulesList`.
const MODULE_IMAGES = [
  IMG_CINEMATIC, // Dashboard
  LAND, // My Lands
  FEAT_FIND, // Find My Land
  CROP, // Crop Care AI
  FEAT_SOIL, // Soil Intelligence
  WEATHER, // Live Weather
  FEAT_DISASTER, // Risk Shield
  IMG_PADDY, // Disaster Map
  IMG_DIGITAL_TWIN, // Digital Twin
  FEAT_MARKET, // Mandi Rates
  FEAT_FINANCE, // Financial Simulator
  IMG_WHEAT, // Alerts & Reports
  FEAT_VOICE, // AI Voice Assistant
  IMG_CROP_LEAF, // Mobile App
];

function Modules({ language }: { language: LandLang }) {
  const t = landingCopy[language];
  return (
    <section id="modules" className="relative z-10 bg-background px-4 py-20 md:py-28">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-bold uppercase tracking-[0.22em] text-emerald">{t.modulesKicker}</span>
          <motion.h2
            initial={{ y: 60, clipPath: 'inset(0 0 100% 0)' }}
            whileInView={{ y: 0, clipPath: 'inset(0 0 0% 0)' }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ type: 'spring', stiffness: 80, damping: 18 }}
            className="mt-4 text-[clamp(2.2rem,5vw,4rem)] font-semibold leading-[1] tracking-[-0.055em] text-foreground"
          >
            {t.modulesTitle}
          </motion.h2>
          <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">{t.modulesSub}</p>
        </div>
        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {t.modulesList.map((m, i) => (
            <motion.article
              key={m.title}
              initial={{ y: 44, opacity: 0 }}
              whileInView={{ y: 0, opacity: 1 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ type: 'spring', stiffness: 90, damping: 18, delay: (i % 3) * 0.06 }}
              className="group overflow-hidden rounded-[28px] border border-border bg-card shadow-soft"
            >
              <div className="relative aspect-[16/10] overflow-hidden">
                <img
                  src={MODULE_IMAGES[i] ?? LANDSCAPE}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover transition-transform duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.06]"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-forest-deep/78 via-forest-deep/12 to-transparent" />
                <h3 className="text-shadow-hero absolute inset-x-5 bottom-4 text-xl font-semibold leading-tight tracking-tight text-on-image">
                  {m.title}
                </h3>
              </div>
              <p className="p-5 text-sm leading-relaxed text-muted-foreground">{m.desc}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function LandingPage({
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
  const featuresRef = useRef<HTMLElement>(null);
  const { scrollYProgress: cloudProgress } = useScroll({
    target: featuresRef,
    offset: ['start end', 'end start'],
  });
  const cards: CarouselCard[] = [
    { title: t.c1, desc: t.d1, img: LAND, pos: 'center' },
    { title: t.c2, desc: t.d2, img: CROP, pos: 'center' },
    { title: t.c3, desc: t.d3, img: WEATHER, pos: '65% center' },
    { title: t.c4, desc: t.d4, img: LANDSCAPE, pos: '28% center' },
    { title: t.c5, desc: t.d5, img: LANDSCAPE, pos: '88% bottom' },
  ];
  const labels = {
    preview: t.preview,
    exploreLand: t.exploreLand,
    selected: t.selected,
    illustrative: t.illustrative,
  };

  return (
    <div className="overflow-x-clip bg-background">
      <LandingNavbar
        language={language}
        onToggleLanguage={onToggleLanguage}
        onLogin={onLogin}
        onSignup={onSignup}
      />
      {/* Shared hero → section-2 transition wrapper. Keeping the hero and the
          "Everything your land needs" section inside ONE relative wrapper gives
          the cloud bank a single coordinate system to straddle their boundary.
          The bank lives here (not inside the hero) so it is never trapped — and
          clipped — by the hero's sticky `overflow-hidden` viewport box. */}
      <div className="relative">
        <Hero language={language} />
        <section ref={featuresRef} id="features" className="relative z-10 bg-background px-4 pb-20 pt-10 md:pb-28">
          {/* z-20: above the white section background, below the content. */}
          <CloudTransition progress={cloudProgress} />
          <div className="relative z-30">
            <motion.h2
              initial={{ y: 70, clipPath: 'inset(0 0 100% 0)' }}
              whileInView={{ y: 0, clipPath: 'inset(0 0 0% 0)' }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ type: 'spring', stiffness: 80, damping: 18 }}
              className="mx-auto max-w-2xl text-center text-[clamp(2.6rem,6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.06em] text-foreground"
            >
              {t.needsTitle}
            </motion.h2>
            <div className="mt-10 md:mt-14">
              <CardCarousel items={cards} />
            </div>
            <div className="mt-8 flex justify-center">
              <ShinyButton onClick={onLogin}>{t.explore}</ShinyButton>
            </div>
          </div>
        </section>
      </div>
      <Modules language={language} />
      <section id="about" className="overflow-hidden">
        <Story kicker={t.s1k} title={t.s1t} body={t.s1b} img={LAND} plot onExplore={onLogin} labels={labels} />
        <Story kicker={t.s2k} title={t.s2t} body={t.s2b} img={CROP} flip onExplore={onLogin} labels={labels} />
        <Story kicker={t.s3k} title={t.s3t} body={t.s3b} img={WEATHER} onExplore={onLogin} labels={labels} />
      </section>
      <section className="px-4 pb-6">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[36px] px-6 py-24 text-center">
          <img src={LANDSCAPE} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
          <div className="absolute inset-0 bg-forest-deep/35" />
          <h2 className="text-shadow-hero relative mx-auto max-w-3xl text-[clamp(2.2rem,5vw,4.4rem)] font-semibold leading-[1] tracking-[-0.055em] text-on-image">
            {t.ctaTitle}
          </h2>
          <div className="relative mt-9 flex flex-wrap justify-center gap-3">
            <ShinyButton onClick={onSignup}>{t.start}</ShinyButton>
            <ShinyButton variant="glass" arrow={false} onClick={onLogin}>
              {t.login}
            </ShinyButton>
          </div>
        </div>
      </section>
      <footer className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-10 text-sm text-muted-foreground sm:flex-row">
        <Wordmark />
        <p>{t.footer}</p>
        <p>© 2026 KRISHAK. {t.rights}</p>
      </footer>
      <VoiceOrbPreview language={language} onStart={onSignup} />
    </div>
  );
}
