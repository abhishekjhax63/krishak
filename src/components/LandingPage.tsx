import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  CLOUD,
  CROP,
  LAND,
  LANDSCAPE,
  MOUNTAINS_FAR,
  MOUNTAINS_MID,
  SKY,
  WEATHER,
} from './krishak/assets';
import { BirdFlock } from './krishak/Birds';
import { CardCarousel, type CarouselCard } from './krishak/CardCarousel';
import { LandingNavbar } from './krishak/LandingNavbar';
import { Wordmark } from './krishak/Logo';
import { ShinyButton } from './krishak/ShinyButton';
import { VoiceOrbPreview } from './krishak/VoiceOrbPreview';
import { landingCopy, type LandLang } from './krishak/landingCopy';

// ---------------------------------------------------------------------------
// CINEMATIC HERO — a real valley assembled from independent photographic planes.
//
// Every layer is its own <img> in its own plane. The ONLY transform ever applied
// to the photography is a natural vertical translation (parallax) plus one
// small *uniform* scale for edge safety — never a scaleY compression, rotateX
// perspective, skew or a duplicated landscape plate. The farmland therefore
// keeps its true photographic proportions at every scroll position.
//
// Planes, back → front:
//   1  sky plate            natural blue sky
//   2  distant clouds       small, slow, high above the horizon
//   3  far mountain range   hazy, the slowest-moving terrain
//   4  bird flock           animated SVG silhouettes, sky band only
//   5  mountain clouds      soft, nesting between the ridges
//   6  midground mountains  darker ridges, faster than the far range
//   7  farmland plate       the original landscape — geometrically stable
//   8  foreground clouds    larger, bottom corners only
//   9  headline + copy
//  10  floating glass navbar (rendered by <LandingNavbar/>)
//
// Each terrain plate is revealed through a soft vertical mask, so time spent
// travelling through the valley shows no rectangular boundary — the plates
// share the same sky, so the masks dissolve into genuine atmospheric haze.
// ---------------------------------------------------------------------------

const FAR_MASK = 'linear-gradient(to bottom, transparent 39%, black 58%)';
const MID_MASK = 'linear-gradient(to bottom, transparent 31%, black 50%)';
const FIELD_MASK = 'linear-gradient(to bottom, transparent 44%, black 52%)';

type CloudPlane = 'far' | 'mid' | 'near';

type CloudSpec = {
  id: string;
  plane: CloudPlane;
  cls: string;
  drift: string;
  opacity: number;
  flip?: boolean;
};

// Clouds are deliberately kept out of the centre of the frame so the headline
// band (upper-middle) is never covered, and each plane drifts at its own speed.
const HERO_CLOUDS: CloudSpec[] = [
  { id: 'd1', plane: 'far', cls: 'left-[3%] top-[8%] w-[13%] min-w-[88px]', drift: '78s', opacity: 0.5 },
  { id: 'd2', plane: 'far', cls: 'right-[5%] top-[6%] w-[11%] min-w-[78px]', drift: '92s', opacity: 0.44, flip: true },
  { id: 'd3', plane: 'far', cls: 'right-[30%] top-[13%] w-[8%] min-w-[58px]', drift: '104s', opacity: 0.36 },
  { id: 'm1', plane: 'mid', cls: '-left-[1%] top-[23%] w-[18%] min-w-[120px]', drift: '70s', opacity: 0.5 },
  { id: 'm2', plane: 'mid', cls: '-right-[1%] top-[26%] w-[16%] min-w-[110px]', drift: '76s', opacity: 0.46, flip: true },
  { id: 'f1', plane: 'near', cls: '-left-[13%] bottom-[-10%] w-[33%] min-w-[260px]', drift: '60s', opacity: 0.88 },
  { id: 'f2', plane: 'near', cls: '-right-[14%] bottom-[-12%] w-[34%] min-w-[270px]', drift: '66s', opacity: 0.88, flip: true },
];

const cloudsFor = (plane: CloudPlane) => HERO_CLOUDS.filter((c) => c.plane === plane);

// The two heavy foreground clouds are dropped on small screens to save fill rate.
const NEAR_CLOUDS_DESKTOP = cloudsFor('near');

function CloudPlaneLayer({ items, y }: { items: CloudSpec[]; y: MotionValue<string> }) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {items.map((c) => (
        <motion.div key={c.id} style={{ y }} className={`absolute ${c.cls}`}>
          <img
            src={CLOUD}
            alt=""
            draggable={false}
            decoding="async"
            style={{ ['--drift' as string]: c.drift, opacity: c.opacity }}
            className={`cloud-drift w-full select-none ${c.flip ? '-scale-x-100' : ''}`}
          />
        </motion.div>
      ))}
    </div>
  );
}

/** True on phones / coarse-pointer devices, where layered animation is trimmed. */
function useCompactHero() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px), (pointer: coarse)');
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return compact;
}

/** Pauses every CSS-driven hero animation while the hero is off-screen. */
function useHeroInView(ref: RefObject<HTMLElement | null>) {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return inView;
}

function Hero({ language }: { language: LandLang }) {
  const t = landingCopy[language];
  const ref = useRef<HTMLElement>(null);
  const compact = useCompactHero();
  const inView = useHeroInView(ref);
  const reduce = useReducedMotion();
  // 'end end' ties the progress to the moment the sticky hero releases, so the
  // whole cinematic journey plays while the valley is still pinned in view.
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start start', 'end end'] });

  // Natural vertical translation only — the terrain never changes shape.
  const skyY = useTransform(p, [0, 1], reduce ? ['0%', '0%'] : ['0%', '-4%']);
  const farCloudY = useTransform(p, [0, 1], reduce ? ['0%', '0%'] : ['0%', '-14%']);
  const farY = useTransform(p, [0, 1], reduce ? ['-38%', '-38%'] : ['-38%', '-45%']);
  const midCloudY = useTransform(p, [0, 1], reduce ? ['0%', '0%'] : ['0%', '-38%']);
  const midY = useTransform(p, [0, 1], reduce ? ['-13%', '-13%'] : ['-13%', '-22%']);
  const fieldY = useTransform(p, [0, 1], reduce ? ['0%', '0%'] : ['0%', '-3%']);
  const nearCloudY = useTransform(p, [0, 1], reduce ? ['0%', '0%'] : ['0%', '-16%']);
  const textY = useTransform(p, [0, 1], reduce ? ['0%', '0%'] : ['0%', '-62%']);

  return (
    <section ref={ref} id="top" className="relative h-[200vh]">
      <div className={`sticky top-0 h-screen overflow-hidden ${inView ? '' : 'kr-hero--paused'}`}>
        {/* 1 — natural blue sky */}
        <motion.img
          src={SKY}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ y: skyY, scale: 1.08 }}
          className="absolute inset-0 size-full object-cover object-center"
        />

        {/* 2 — distant clouds above the horizon */}
        <CloudPlaneLayer items={cloudsFor('far')} y={farCloudY} />

        {/* 3 — hazy distant mountain range */}
        {!compact && (
          <motion.img
            src={MOUNTAINS_FAR}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{ y: farY, scale: 1.06, maskImage: FAR_MASK, WebkitMaskImage: FAR_MASK }}
            className="absolute inset-0 size-full object-cover object-center"
          />
        )}

        {/* 4 — the flock crossing the sky */}
        <BirdFlock compact={compact} />

        {/* 5 — soft clouds nesting between the ridges */}
        <CloudPlaneLayer items={cloudsFor('mid')} y={midCloudY} />

        {/* 6 — darker midground ridges */}
        <motion.img
          src={MOUNTAINS_MID}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ y: midY, scale: 1.06, maskImage: MID_MASK, WebkitMaskImage: MID_MASK }}
          className="absolute inset-0 size-full object-cover object-center"
        />

        {/* 7 — the original agricultural landscape, held geometrically stable */}
        <motion.img
          src={LANDSCAPE}
          alt="Lush green terraced Indian farmland beneath layered mountain ridges under a blue sky"
          draggable={false}
          style={{ y: fieldY, scale: 1.04, maskImage: FIELD_MASK, WebkitMaskImage: FIELD_MASK }}
          className="absolute inset-0 size-full object-cover object-center"
        />

        {/* 8 — larger foreground clouds, kept to the bottom corners */}
        <CloudPlaneLayer items={compact ? cloudsFor('near').slice(0, 1) : NEAR_CLOUDS_DESKTOP} y={nearCloudY} />

        {/* 9 — headline + supporting copy */}
        <motion.div style={{ y: textY }} className="absolute inset-x-0 top-[30%] z-40 px-5 text-center sm:top-[31%]">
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

// Field outline expressed in the source photo's own pixel grid (land_aerial.jpg
// is 896x1200). The SVG uses the same viewBox, so the boundary stays aligned to
// the photographed field at every screen size.
const FIELD = 'M330 432 L470 424 L566 448 L556 700 L470 772 L338 748 Z';
const VERTICES: [number, number][] = [
  [330, 432],
  [470, 424],
  [566, 448],
  [338, 748],
  [556, 700],
];

function FieldSelection({ p, label }: { p: MotionValue<number>; label: string }) {
  const pathLength = useTransform(p, [0.22, 0.42], [0, 1]);
  const fill = useTransform(p, [0.38, 0.48], [0, 0.16]);
  const dots = useTransform(p, [0.4, 0.46], [0, 1]);
  const scan = useTransform(p, [0.42, 0.62], [440, 730]);
  const clip = useTransform(p, [0.44, 0.52], [
    'inset(0 100% 0 0 round 999px)',
    'inset(0 0% 0 0 round 999px)',
  ]);
  return (
    <>
      <svg viewBox="0 0 896 1200" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden="true">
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
          <motion.rect x="345" width="200" height="20" fill="url(#scan-grad)" style={{ y: scan }} />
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
        {VERTICES.map(([x, yy]) => (
          <motion.circle
            key={`${x}-${yy}`}
            cx={x}
            cy={yy}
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
        className="glass-nav absolute left-1/2 top-[36%] flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-forest-deep sm:left-[58%]"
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
  aspect = 'aspect-[4/5]',
  onExplore,
  labels,
}: {
  kicker: string;
  title: string;
  body: string;
  img: string;
  flip?: boolean;
  plot?: boolean;
  aspect?: string;
  onExplore: () => void;
  labels: { preview: string; exploreLand: string; selected: string; illustrative: string };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const clip = useTransform(p, [0.05, 0.36], [
    'inset(18% 18% 18% 18% round 48px)',
    'inset(0% 0% 0% 0% round 32px)',
  ]);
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
        <motion.div style={{ clipPath: clip }} className={`relative ${aspect} overflow-hidden rounded-[32px] shadow-card`}>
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
      <Hero language={language} />
      <section id="features" className="relative z-10 -mt-[20vh] bg-background px-4 pb-20 pt-10 md:pb-28">
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(100%-2px)] h-[24vh] overflow-hidden" aria-hidden="true">
          <img
            src={CLOUD}
            alt=""
            className="cloud-drift absolute -left-[13%] bottom-[-40%] w-[50%] min-w-[360px] max-w-none opacity-45"
            style={{ ['--drift' as string]: '64s' }}
          />
          <img
            src={CLOUD}
            alt=""
            className="cloud-drift absolute -right-[15%] bottom-[-48%] w-[46%] min-w-[340px] max-w-none -scale-x-100 opacity-38"
            style={{ ['--drift' as string]: '76s' }}
          />
          <div className="absolute inset-x-0 bottom-0 h-[54%] bg-gradient-to-t from-background to-transparent" />
        </div>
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
      </section>

      <section id="about" className="overflow-hidden">
        <Story kicker={t.s1k} title={t.s1t} body={t.s1b} img={LAND} plot aspect="aspect-[896/1200]" onExplore={onLogin} labels={labels} />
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
