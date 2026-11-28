import React, { useId, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';

/**
 * KRISHAK premium brand emblem.
 *
 * An original vector illustration of two Indian (zebu) bullocks yoked to a
 * traditional bullock cart (bailgadi), set inside a metallic emerald-and-gold
 * circular emblem with subtle agricultural field lines beneath the cart.
 *
 * - One reusable component, two variants ('full' | 'simple') and any size.
 * - Optional one-time assembly intro animation (~1.6s).
 * - Idle metallic shine sweep every ~5s, clipped to the emblem.
 * - Desktop hover: 3D tilt, gold sweep, gentle wheel turn, emerald glow.
 * - Honours `prefers-reduced-motion`.
 */
export interface KrishakLogoProps {
  /** Rendered square size in pixels. */
  size?: number;
  /** Play the one-time assembly (intro) animation. */
  animate?: boolean;
  /** Enable desktop hover interactivity (tilt, shine, wheel turn, emerald glow). */
  interactive?: boolean;
  /** Force a variant; by default 'simple' is used automatically for small sizes. */
  variant?: 'full' | 'simple';
  className?: string;
}

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** Agricultural field lines beneath the cart. */
const FIELD_LINES = ['M16 70 Q48 62 80 70', 'M20 77 Q48 69 76 77', 'M26 84 Q48 77 70 84'];

const SPOKE_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

interface WheelProps {
  cx: number;
  cy: number;
  r: number;
  delay: number;
  play: boolean;
  uid: string;
  far?: boolean;
}

/** A single spoked bailgadi wheel, revealed with a spin-in. */
function Wheel({ cx, cy, r, delay, play, uid, far = false }: WheelProps) {
  return (
    <motion.g
      initial={play ? { opacity: 0, scale: 0.35, rotate: -150 } : false}
      animate={play ? { opacity: 1, scale: 1, rotate: 0 } : undefined}
      transition={{ duration: 0.55, delay, ease: EASE }}
      style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
    >
      <g opacity={far ? 0.5 : 1}>
        <g className="kr-logo__wheel" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill={far ? '#0a3a28' : 'rgba(8,46,32,0.62)'}
            stroke={`url(#${uid}-gold)`}
            strokeWidth={far ? 1.4 : 2.2}
          />
          <circle
            cx={cx}
            cy={cy}
            r={Math.max(r - 3, 2)}
            fill="none"
            stroke="#f5e3a1"
            strokeOpacity="0.4"
            strokeWidth="0.7"
          />
          <g stroke={far ? '#c9a94a' : `url(#${uid}-gold)`} strokeWidth={far ? 0.9 : 1.2} strokeLinecap="round">
            {SPOKE_ANGLES.map((a) => {
              const rad = (a * Math.PI) / 180;
              return (
                <line
                  key={a}
                  x1={cx + Math.cos(rad) * 1.8}
                  y1={cy + Math.sin(rad) * 1.8}
                  x2={cx + Math.cos(rad) * (r - 2.4)}
                  y2={cy + Math.sin(rad) * (r - 2.4)}
                />
              );
            })}
          </g>
          <circle cx={cx} cy={cy} r={far ? 1.4 : 2} fill={`url(#${uid}-gold)`} />
        </g>
      </g>
    </motion.g>
  );
}

interface BullockProps {
  fill: string;
  stroke: string;
  detail: boolean;
}

/** A stylised Indian bullock (zebu), drawn facing left. */
function Bullock({ fill, stroke, detail }: BullockProps) {
  return (
    <g>
      {/* Tail */}
      <path
        d="M42.5 40.5 C46 43.5 46.1 47 45.1 50"
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="45.1" cy="50.8" r="1.5" fill={stroke} />

      {/* Far legs */}
      {detail && (
        <g stroke={stroke} strokeWidth="2.1" strokeLinecap="round" opacity="0.7">
          <path d="M30 50 L29.6 58.6" />
          <path d="M36.5 50 L37 58.6" />
        </g>
      )}

      {/* Near legs */}
      <g stroke={stroke} strokeWidth="2.6" strokeLinecap="round">
        <path d="M26 50 L25.1 59.4" />
        <path d="M40 50 L41 59.4" />
      </g>

      {/* Torso, hump, neck & head as one silhouette */}
      <g fill={fill}>
        <ellipse cx="32" cy="44" rx="11.5" ry="6.4" />
        <ellipse cx="28" cy="38.7" rx="5.2" ry="3.7" />
        <path d="M24.5 40.5 Q19.5 41.5 18 46.5 Q21.5 48.2 25 47 Z" />
        <ellipse cx="17" cy="46.6" rx="3.7" ry="2.7" transform="rotate(-14 17 46.6)" />
        <ellipse cx="14.3" cy="46.1" rx="1.6" ry="1.2" />
      </g>

      {/* Ear, eye & horns */}
      <ellipse cx="21" cy="41.7" rx="2.4" ry="1.3" transform="rotate(-28 21 41.7)" fill={stroke} />
      <circle cx="18.1" cy="45.4" r="0.8" fill="#082e20" />
      <g fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round">
        <path d="M18.8 43.4 C16.5 40 15 38 12.6 37.4" />
        <path d="M21 43.2 C21.4 39.5 22.6 37.3 24.9 35.9" />
      </g>
    </g>
  );
}

export const KrishakLogo: React.FC<KrishakLogoProps> = ({
  size = 40,
  animate = true,
  interactive = true,
  variant,
  className = '',
}) => {
  const rawId = useId();
  const uid = useMemo(() => `krl${rawId.replace(/[^a-zA-Z0-9]/g, '')}`, [rawId]);
  const reduced = useReducedMotion();
  const play = animate && !reduced;
  const full = (variant ?? (size < 38 ? 'simple' : 'full')) === 'full';

  const hoverProps =
    interactive && !reduced
      ? {
          whileHover: { rotateX: 7, rotateY: -9, scale: 1.045 },
          whileTap: { scale: 0.98 },
        }
      : {};

  return (
    <motion.span
      className={`kr-logo ${className}`}
      style={{ width: size, height: size, transformPerspective: 700, transformStyle: 'preserve-3d' }}
      transition={{ type: 'spring', stiffness: 220, damping: 18 }}
      {...hoverProps}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 96 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <radialGradient id={`${uid}-disc`} cx="38%" cy="28%" r="78%">
            <stop offset="0%" stopColor="#12855c" />
            <stop offset="46%" stopColor="#0a5138" />
            <stop offset="100%" stopColor="#082e20" />
          </radialGradient>
          <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f7ecc0" />
            <stop offset="18%" stopColor="#e9d07a" />
            <stop offset="38%" stopColor="#d4af37" />
            <stop offset="56%" stopColor="#8a6a1e" />
            <stop offset="72%" stopColor="#f5e3a1" />
            <stop offset="88%" stopColor="#d4af37" />
            <stop offset="100%" stopColor="#a87b24" />
          </linearGradient>
          <linearGradient id={`${uid}-bull`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fdf6d8" />
            <stop offset="55%" stopColor="#f5e3a1" />
            <stop offset="100%" stopColor="#d9b954" />
          </linearGradient>
          <linearGradient id={`${uid}-shine`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="42%" stopColor="#ffffff" stopOpacity="0.7" />
            <stop offset="50%" stopColor="#fff6d6" stopOpacity="0.95" />
            <stop offset="58%" stopColor="#ffffff" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={`${uid}-glow`} cx="50%" cy="62%" r="62%">
            <stop offset="0%" stopColor="#2ad68e" stopOpacity="0.5" />
            <stop offset="68%" stopColor="#008f58" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#008f58" stopOpacity="0" />
          </radialGradient>
          <clipPath id={`${uid}-clip`}>
            <circle cx="48" cy="48" r="43" />
          </clipPath>
        </defs>

        {/* Emblem disc */}
        <motion.circle
          cx="48"
          cy="48"
          r="43"
          fill={`url(#${uid}-disc)`}
          initial={play ? { opacity: 0, scale: 0.86 } : false}
          animate={play ? { opacity: 1, scale: 1 } : undefined}
          transition={{ duration: 0.42, ease: EASE }}
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        />

        {/* Subtle glass-like surface reflection */}
        <ellipse cx="37" cy="30" rx="24" ry="16" fill="#ffffff" opacity="0.06" transform="rotate(-24 37 30)" />

        {/* Controlled emerald illumination (revealed on hover) */}
        <circle className="kr-logo__glow" cx="48" cy="48" r="43" fill={`url(#${uid}-glow)`} pointerEvents="none" />

        <g clipPath={`url(#${uid}-clip)`}>
          {/* Field lines */}
          {FIELD_LINES.slice(0, full ? 3 : 2).map((d, i) => (
            <motion.path
              key={d}
              d={d}
              fill="none"
              stroke="#c7f17b"
              strokeOpacity="0.4"
              strokeWidth="1.5"
              strokeLinecap="round"
              initial={play ? { pathLength: 0 } : false}
              animate={play ? { pathLength: 1 } : undefined}
              transition={{ duration: 0.45, delay: 0.06 + i * 0.07, ease: EASE }}
            />
          ))}

          {/* Far wheels */}
          {full && (
            <>
              <Wheel cx={55} cy={51} r={7} delay={0.36} play={play} uid={uid} far />
              <Wheel cx={76} cy={51} r={7} delay={0.4} play={play} uid={uid} far />
            </>
          )}

          {/* Far bullock */}
          <g transform="translate(-5.6 -4) scale(0.94)">
            <motion.g
              initial={play ? { opacity: 0, x: -5 } : false}
              animate={play ? { opacity: 0.62, x: 0 } : undefined}
              transition={{ duration: 0.5, delay: 0.7, ease: EASE }}
            >
              <Bullock fill="#9c7f2e" stroke="#c9a94a" detail={false} />
            </motion.g>
          </g>

          {/* Cart */}
          <motion.g
            initial={play ? { opacity: 0 } : false}
            animate={play ? { opacity: 1 } : undefined}
            transition={{ duration: 0.4, delay: 0.56, ease: EASE }}
          >
            {/* Drawbar / shaft to the yoke */}
            <motion.path
              d="M42.5 50 L30 52.5"
              fill="none"
              stroke={`url(#${uid}-gold)`}
              strokeWidth="2.6"
              strokeLinecap="round"
              initial={play ? { pathLength: 0 } : false}
              animate={play ? { pathLength: 1 } : undefined}
              transition={{ duration: 0.32, delay: 0.6, ease: EASE }}
            />
            {full && (
              <path d="M42.5 47.6 L29 49.2" stroke="#d4af37" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
            )}
            <path d="M27.4 52.7 H31.6" stroke="#f5e3a1" strokeWidth="2.2" strokeLinecap="round" />

            {/* Canopy over the cart bed */}
            <path d="M43 40 C48 23.5 78.5 23.5 83.5 40" fill={`url(#${uid}-gold)`} opacity="0.22" />
            {full && (
              <g stroke="#f5e3a1" strokeWidth="0.9" opacity="0.6">
                <path d="M52 31 V39.5" />
                <path d="M63 27 V39.5" />
                <path d="M74 31 V39.5" />
              </g>
            )}
            <motion.path
              d="M43 40 C48 23.5 78.5 23.5 83.5 40"
              fill="none"
              stroke={`url(#${uid}-gold)`}
              strokeWidth="2"
              strokeLinecap="round"
              initial={play ? { pathLength: 0 } : false}
              animate={play ? { pathLength: 1 } : undefined}
              transition={{ duration: 0.45, delay: 0.62, ease: EASE }}
            />

            {/* Cart bed */}
            <motion.path
              d="M43.5 46.6 H83 Q84.6 46.6 84.6 48.2 V50 Q84.6 51.6 83 51.6 H43.5 Q41.9 51.6 41.9 50 V48.2 Q41.9 46.6 43.5 46.6 Z"
              fill={`url(#${uid}-gold)`}
              initial={play ? { opacity: 0, scaleX: 0.2 } : false}
              animate={play ? { opacity: 1, scaleX: 1 } : undefined}
              transition={{ duration: 0.4, delay: 0.58, ease: EASE }}
              style={{ transformBox: 'fill-box', transformOrigin: 'left center' }}
            />
            {/* Front & rear boards */}
            <path d="M46 39.6 H49 V47 H46 Z" fill={`url(#${uid}-gold)`} />
            <path d="M79 39.6 H82 V47 H79 Z" fill={`url(#${uid}-gold)`} />
          </motion.g>

          {/* Near wheels — a bailgadi rides on two large wheels, so both are
              always drawn; the extra perspective hints stay in the full emblem. */}
          <Wheel cx={55} cy={54} r={8.5} delay={0.44} play={play} uid={uid} />
          <Wheel cx={76} cy={54} r={8.5} delay={0.5} play={play} uid={uid} />

          {/* Near bullock */}
          <g transform="translate(-2 0)">
            <motion.g
              initial={play ? { opacity: 0, x: -6 } : false}
              animate={play ? { opacity: 1, x: 0 } : undefined}
              transition={{ duration: 0.5, delay: 0.82, ease: EASE }}
            >
              <Bullock fill={`url(#${uid}-bull)`} stroke="#f5e3a1" detail={full} />
            </motion.g>
          </g>
        </g>

        {/* Outer metallic ring */}
        <motion.circle
          cx="48"
          cy="48"
          r="43.4"
          fill="none"
          stroke={`url(#${uid}-gold)`}
          strokeWidth="2.6"
          initial={play ? { pathLength: 0, opacity: 0 } : false}
          animate={play ? { pathLength: 1, opacity: 1 } : undefined}
          transition={{ duration: 0.5, delay: 1.02, ease: EASE }}
        />
        <circle cx="48" cy="48" r="39.6" fill="none" stroke="#f5e3a1" strokeOpacity="0.32" strokeWidth="0.8" />

        {/* Metallic shine sweep — clipped to the emblem, crosses everything last */}
        <g clipPath={`url(#${uid}-clip)`}>
          <g transform="rotate(22 48 48)">
            <rect
              className="kr-logo__shine"
              x="20"
              y="-40"
              width="26"
              height="180"
              fill={`url(#${uid}-shine)`}
            />
          </g>
        </g>
      </svg>
    </motion.span>
  );
};
