/**
 * A small flock of distant birds for the cinematic hero sky.
 *
 * Each bird is a lightweight animated SVG silhouette. The flock is deliberately
 * irregular: every bird gets its own altitude, size, travel speed, entrance
 * delay, wing-flap tempo and flap phase, and roughly half of them glide (slow,
 * shallow wing beats) between bursts of flapping so the group never beats as a
 * single mechanical unit. Birds fly left-to-right across the sky band only —
 * they never reach the navbar or the headline band below.
 *
 * Motion is pure CSS transforms (translate / scaleY), so it stays on the
 * compositor and is paused automatically when the hero leaves the viewport or
 * when the visitor prefers reduced motion.
 */

export type BirdSpec = {
  /** Vertical position inside the hero, % of the hero height (sky band only). */
  top: number;
  /** Rendered width in px — deliberately small next to the mountains. */
  size: number;
  /** Seconds to cross the whole sky. */
  dur: number;
  /** Negative offset so the flock is already spread out on load. */
  delay: number;
  /** Wing-beat cycle length in seconds. */
  flap: number;
  /** Wing-beat phase offset in seconds. */
  flapDelay: number;
  /** true = mostly gliding, false = steady flapping. */
  glide: boolean;
  /** Silhouette colour. */
  tone: string;
};

// Desktop — seven birds at staggered altitudes and speeds.
const DESKTOP: BirdSpec[] = [
  { top: 12, size: 15, dur: 46, delay: -6, flap: 0.72, flapDelay: -0.2, glide: false, tone: '#2c3a34' },
  { top: 17, size: 11, dur: 58, delay: -31, flap: 0.94, flapDelay: -0.5, glide: true, tone: '#33443c' },
  { top: 14, size: 13, dur: 52, delay: -18, flap: 0.66, flapDelay: -0.35, glide: false, tone: '#2a3831' },
  { top: 22, size: 9, dur: 64, delay: -44, flap: 1.05, flapDelay: -0.7, glide: true, tone: '#3a4a42' },
  { top: 19, size: 12, dur: 41, delay: -27, flap: 0.8, flapDelay: -0.15, glide: false, tone: '#2e3c35' },
  { top: 25, size: 10, dur: 61, delay: -12, flap: 1.0, flapDelay: -0.55, glide: true, tone: '#37463e' },
  { top: 15, size: 12, dur: 49, delay: -3, flap: 0.7, flapDelay: -0.42, glide: false, tone: '#2b3932' },
];

// Mobile — a smaller flock so low-powered phones stay smooth.
const MOBILE: BirdSpec[] = [
  { top: 14, size: 11, dur: 50, delay: -19, flap: 0.78, flapDelay: -0.3, glide: false, tone: '#2c3a34' },
  { top: 21, size: 9, dur: 63, delay: -41, flap: 0.96, flapDelay: -0.6, glide: true, tone: '#37463e' },
  { top: 17, size: 10, dur: 44, delay: -8, flap: 0.7, flapDelay: -0.2, glide: false, tone: '#2e3c35' },
];

function BirdGlyph({ tone, glide, flap, flapDelay }: Pick<BirdSpec, 'tone' | 'glide' | 'flap' | 'flapDelay'>) {
  return (
    <svg viewBox="0 0 24 14" className="kr-bird__svg" aria-hidden="true">
      {/* Wings pivot around the body line, so scaling the group reads as a flap. */}
      <g
        className={`kr-bird__wings ${glide ? 'kr-bird__wings--glide' : ''}`}
        fill={tone}
        style={{ animationDuration: `${flap}s`, animationDelay: `${flapDelay}s` }}
      >
        <path d="M11.3 6.1C8.6 2.1 4.8 0.7 0.4 2.6c3.3 0.3 6.1 1.6 8.2 4.2z" />
        <path d="M12.7 6.1C15.4 2.1 19.2 0.7 23.6 2.6c-3.3 0.3-6.1 1.6-8.2 4.2z" />
        <path d="M11.35 6.1h1.3L12 9.9z" />
      </g>
    </svg>
  );
}

export function BirdFlock({ compact = false }: { compact?: boolean }) {
  const birds = compact ? MOBILE : DESKTOP;
  return (
    <div className="kr-birds pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {birds.map((b, i) => (
        <div
          key={i}
          className="kr-bird absolute"
          style={{
            top: `${b.top}%`,
            width: b.size,
            animationDuration: `${b.dur}s`,
            animationDelay: `${b.delay}s`,
          }}
        >
          <div className="kr-bird__arc" style={{ animationDuration: `${(b.dur / 4).toFixed(1)}s`, animationDelay: `${b.delay}s` }}>
            <BirdGlyph tone={b.tone} glide={b.glide} flap={b.flap} flapDelay={b.flapDelay} />
          </div>
        </div>
      ))}
    </div>
  );
}
