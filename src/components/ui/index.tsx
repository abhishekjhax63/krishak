/* ==========================================================================
   PHASE 1 — PREMIUM INTERNAL DESIGN SYSTEM
   Shared component library used by every redesigned internal screen.
   Every interactive element forwards its real handler/type so functionality
   is never replaced by decoration.
   ========================================================================== */
import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type CSSProperties,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { ArrowRight, Inbox, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';

export { BrandMark as KrishakLogo } from '../BrandMark';
export { VoiceAssistantOrb } from '../VoiceAssistantOrb';

/* ------------------------------------------------------------------ utils */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------ chip */
export type ChipTone = 'neutral' | 'emerald' | 'gold' | 'lime';

export function Chip({
  children,
  tone = 'neutral',
  className,
  dot,
}: {
  children: ReactNode;
  tone?: ChipTone;
  className?: string;
  dot?: string;
}) {
  return (
    <span
      className={cx(
        'kr-chip',
        tone === 'emerald' && 'kr-chip--emerald',
        tone === 'gold' && 'kr-chip--gold',
        tone === 'lime' && 'kr-chip--lime',
        className,
      )}
    >
      {dot ? <span className="kr-dot" style={{ background: dot, color: dot }} /> : null}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------ PremiumCard */
export function PremiumCard({
  children,
  className,
  interactive = false,
  tone = 'plain',
  as: Tag = 'div',
  ...rest
}: {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
  tone?: 'plain' | 'emerald' | 'forest' | 'ivory';
  as?: 'div' | 'section' | 'article';
} & HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      className={cx(
        'kr-card',
        tone === 'emerald' && 'kr-card--emerald',
        tone === 'forest' && 'kr-card--forest',
        tone === 'ivory' && 'kr-surface-ivory',
        interactive && 'kr-card--interactive',
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/* ------------------------------------------------------------ GlassPanel */
export function GlassPanel({
  children,
  className,
  dark = false,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  dark?: boolean;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('kr-panel-glass', dark && 'kr-panel-glass--dark', className)} {...rest}>
      {children}
    </div>
  );
}

/* ---------------------------------------------------------- PremiumButton */
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'gold';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface PremiumButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  arrow?: boolean;
  icon?: ReactNode;
  magnetic?: boolean;
  fullWidth?: boolean;
}

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[0.8rem] rounded-xl gap-1.5',
  md: 'h-11 px-5 text-sm rounded-2xl gap-2',
  lg: 'h-13 px-7 text-base rounded-2xl gap-2.5',
};

/**
 * PremiumButton — the canonical internal action.
 * Primary: deep-emerald gradient + glossy sheen. Secondary: frosted glass.
 * Every prop is forwarded to the underlying <button>, so onClicks, types and
 * disabled states always behave exactly like a native button.
 */
export const PremiumButton = forwardRef<HTMLButtonElement, PremiumButtonProps>(function PremiumButton(
  {
    children,
    variant = 'primary',
    size = 'md',
    loading = false,
    arrow = false,
    icon,
    magnetic = true,
    fullWidth = false,
    className,
    disabled,
    onMouseMove,
    onMouseLeave,
    ...rest
  },
  ref,
) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 260, damping: 18 });
  const sy = useSpring(my, { stiffness: 260, damping: 18 });

  const surface =
    variant === 'primary'
      ? 'shiny-primary text-white border border-white/12'
      : variant === 'gold'
        ? 'shiny-gold text-[#3a2c07] border border-[#c9a233]/50'
        : variant === 'secondary'
          ? 'glass-secondary'
          : 'bg-transparent text-[color:var(--kr-premium-ink)] hover:bg-[color:var(--kr-surface-ivory)]';

  const useMagnet = magnetic && !reduce && variant !== 'ghost';
  // Native button props are forwarded verbatim so every action still fires.
  const nativeProps = rest as unknown as ComponentProps<typeof motion.button>;

  return (
    <motion.button
      ref={ref}
      disabled={disabled || loading}
      style={useMagnet ? { x: sx, y: sy } : undefined}
      onMouseMove={
        useMagnet
          ? (e) => {
              const r = e.currentTarget.getBoundingClientRect();
              mx.set((e.clientX - r.left - r.width / 2) * 0.12);
              my.set((e.clientY - r.top - r.height / 2) * 0.2);
              onMouseMove?.(e);
            }
          : onMouseMove
      }
      onMouseLeave={
        useMagnet
          ? (e) => {
              mx.set(0);
              my.set(0);
              onMouseLeave?.(e);
            }
          : onMouseLeave
      }
      className={cx(
        'group relative inline-flex items-center justify-center font-semibold',
        'transition-[transform,box-shadow,background-color,color] duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--kr-deep-emerald)]',
        'disabled:cursor-not-allowed disabled:opacity-55',
        SIZE_CLASS[size],
        surface,
        variant === 'gold' && 'kr-hairline-gold',
        fullWidth && 'w-full',
        className,
      )}
      {...nativeProps}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : icon ? (
        <span className="inline-flex shrink-0 items-center">{icon}</span>
      ) : null}
      <span className="truncate">{children}</span>
      {arrow && !loading ? (
        <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden />
      ) : null}
    </motion.button>
  );
});

/* ----------------------------------------------------------- GlassButton */
export function GlassButton({ className, children, ...rest }: PremiumButtonProps) {
  return (
    <PremiumButton variant="secondary" magnetic={false} className={className} {...rest}>
      {children}
    </PremiumButton>
  );
}

/* --------------------------------------------------------- PremiumInput */
export interface PremiumInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
}

export const PremiumInput = forwardRef<HTMLInputElement, PremiumInputProps>(function PremiumInput(
  { label, hint, error, leading, trailing, className, id, ...rest },
  ref,
) {
  const inputId = id ?? rest.name ?? `kr-input-${Math.random().toString(36).slice(2, 8)}`;
  return (
    <div className="w-full">
      {label ? (
        <label htmlFor={inputId} className="kr-label mb-1.5 block">
          {label}
        </label>
      ) : null}
      <div className="relative flex items-center">
        {leading ? (
          <span className="pointer-events-none absolute left-3 inline-flex text-[color:var(--kr-secondary-text)]">
            {leading}
          </span>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          className={cx('kr-field', Boolean(leading) && 'pl-10', Boolean(trailing) && 'pr-10', error && 'border-red-400', className)}
          {...rest}
        />
        {trailing ? <span className="absolute right-3 inline-flex text-[color:var(--kr-secondary-text)]">{trailing}</span> : null}
      </div>
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>
      ) : hint ? (
        <p className="kr-caption mt-1.5">{hint}</p>
      ) : null}
    </div>
  );
});

/* -------------------------------------------------------------- BentoGrid */
export function BentoGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('kr-bento', className)}>{children}</div>;
}

export function BentoItem({
  children,
  span = 12,
  className,
}: {
  children: ReactNode;
  /** 12-column desktop span. Tablet halves to 6, mobile to 2. */
  span?: number;
  className?: string;
}) {
  // Inline CSS custom property keeps the span responsive without runtime JS.
  return (
    <div className={cx('kr-bento-item', className)} style={{ '--kr-span': span } as CSSProperties}>
      {children}
    </div>
  );
}

/* -------------------------------------------------------- SectionHeader */
export function SectionHeader({
  title,
  subtitle,
  icon,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('mb-3 flex items-start justify-between gap-3', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon ? (
          <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-deep-emerald)] ring-1 ring-[color:var(--kr-soft-border)]">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <h2 className="kr-h2">{title}</h2>
          {subtitle ? <p className="kr-caption mt-0.5">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* ---------------------------------------------------- AnimatedStatistic */
export function AnimatedStatistic({
  value,
  label,
  unit,
  icon,
  tone = 'plain',
  loading = false,
  decimals = 0,
  className,
}: {
  value: number | null | undefined;
  label: ReactNode;
  unit?: string;
  icon?: ReactNode;
  tone?: 'plain' | 'emerald' | 'gold';
  loading?: boolean;
  decimals?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    // Only animate once a real value has arrived — never animate placeholders.
    if (value == null || loading) return;
    const target = value;
    const from = fromRef.current;
    if (reduce) {
      setDisplay(target);
      fromRef.current = target;
      return;
    }
    const dur = 900;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (target - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, loading, reduce]);

  const shown =
    value == null
      ? '—'
      : loading
        ? '—'
        : display.toLocaleString('en-IN', {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          });

  if (loading) {
    return (
      <div className={cx('kr-stat', className)}>
        <div className="kr-skeleton mb-3 h-4 w-24" />
        <div className="kr-skeleton h-8 w-16" />
      </div>
    );
  }

  return (
    <div
      className={cx(
        'kr-stat',
        tone === 'emerald' && 'kr-card--emerald',
        tone === 'gold' && 'kr-hairline-gold',
        className,
      )}
    >
      <div className="relative z-10">
        <div className="flex items-center gap-2">
          {icon ? (
            <span
              className={cx(
                'inline-flex size-7 items-center justify-center rounded-lg',
                tone === 'plain'
                  ? 'bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-deep-emerald)]'
                  : 'bg-white/15 text-white',
              )}
            >
              {icon}
            </span>
          ) : null}
          <span className={cx('kr-label truncate', tone !== 'plain' && 'text-white/75')}>{label}</span>
        </div>
        <div className={cx('kr-num-lg mt-2 flex items-baseline gap-1', tone !== 'plain' && 'text-white')}>
          <span>{shown}</span>
          {unit ? (
            <span className={cx('text-sm font-semibold', tone === 'plain' ? 'text-[color:var(--kr-secondary-text)]' : 'text-white/70')}>
              {unit}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- RiskIndicator */
export type RiskLevel = 'high' | 'moderate' | 'low' | 'unknown';

const RISK_COLOR: Record<RiskLevel, string> = {
  high: 'var(--kr-risk-high)',
  moderate: 'var(--kr-risk-moderate)',
  low: 'var(--kr-risk-low)',
  unknown: 'var(--kr-risk-unknown)',
};

export function RiskIndicator({
  level,
  label,
  size = 'md',
  pulse = false,
  className,
}: {
  level: RiskLevel;
  label?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  pulse?: boolean;
  className?: string;
}) {
  const color = RISK_COLOR[level];
  const dim = size === 'sm' ? 'size-2.5' : size === 'lg' ? 'size-4' : 'size-3';
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <span
        className={cx('kr-dot', dim, pulse && level === 'high' && 'kr-risk-pulse')}
        style={{ background: color, color }}
        aria-hidden
      />
      {label ? (
        <span
          className={cx(
            'font-semibold',
            size === 'lg' ? 'text-sm' : 'text-xs',
            'text-[color:var(--kr-premium-ink)]',
          )}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}

export function riskLevelFromSeverity(severity?: string | null): RiskLevel {
  switch ((severity ?? '').toLowerCase()) {
    case 'high':
    case 'critical':
    case 'severe':
      return 'high';
    case 'moderate':
    case 'medium':
    case 'warning':
      return 'moderate';
    case 'low':
    case 'safe':
    case 'info':
      return 'low';
    default:
      return 'unknown';
  }
}

/* --------------------------------------------------------- DataSourceLabel */
export function DataSourceLabel({
  source,
  observedAt,
  estimated,
  className,
}: {
  source: ReactNode;
  observedAt?: ReactNode;
  estimated?: boolean;
  className?: string;
}) {
  return (
    <div className={cx('flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] text-[color:var(--kr-secondary-text)]', className)}>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-1.5 rounded-full bg-[color:var(--kr-deep-emerald)]" aria-hidden />
        {source}
      </span>
      {observedAt ? <span className="opacity-70">• {observedAt}</span> : null}
      {estimated ? (
        <span className="rounded-full bg-[color:var(--kr-surface-sunken)] px-1.5 py-0.5 font-semibold uppercase tracking-wide opacity-80">
          Est.
        </span>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------- LoadingSkeleton */
export function LoadingSkeleton({ className, lines = 3 }: { className?: string; lines?: number }) {
  return (
    <div className={cx('space-y-2', className)} role="status" aria-busy="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="kr-skeleton h-4" style={{ width: `${100 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cx('kr-card p-5', className)} role="status" aria-busy="true">
      <div className="kr-skeleton mb-3 h-5 w-1/3" />
      <div className="kr-skeleton mb-2 h-3 w-full" />
      <div className="kr-skeleton h-3 w-4/5" />
    </div>
  );
}

/* --------------------------------------------------------------- EmptyState */
export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center rounded-3xl border border-dashed border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-6 py-10 text-center',
        className,
      )}
    >
      <span className="mb-3 inline-flex size-12 items-center justify-center rounded-2xl bg-white text-[color:var(--kr-deep-emerald)] shadow-[var(--kr-shadow-sm)]">
        {icon ?? <Inbox className="size-6" />}
      </span>
      <p className="kr-h3">{title}</p>
      {description ? <p className="kr-body mt-1 max-w-sm">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/* --------------------------------------------------------------- ErrorState */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = 'Retry',
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center rounded-3xl border border-red-200 bg-red-50/70 px-6 py-10 text-center',
        className,
      )}
      role="alert"
    >
      <span className="mb-3 inline-flex size-12 items-center justify-center rounded-2xl bg-white text-red-600 shadow-[var(--kr-shadow-sm)]">
        <TriangleAlert className="size-6" />
      </span>
      <p className="kr-h3">{title}</p>
      {description ? <p className="kr-body mt-1 max-w-md">{description}</p> : null}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {onRetry ? (
          <PremiumButton variant="primary" size="sm" icon={<RefreshCw className="size-4" />} onClick={onRetry}>
            {retryLabel}
          </PremiumButton>
        ) : null}
        {action}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- MapControl */
export function MapControl({
  children,
  className,
  orientation = 'vertical',
}: {
  children: ReactNode;
  className?: string;
  orientation?: 'vertical' | 'horizontal';
}) {
  return (
    <div
      className={cx(
        'kr-panel-glass flex overflow-hidden p-1',
        orientation === 'vertical' ? 'flex-col' : 'flex-row',
        className,
      )}
      role="group"
    >
      {children}
    </div>
  );
}

export function MapControlButton({
  active = false,
  label,
  onClick,
  icon,
  className,
  disabled,
}: {
  active?: boolean;
  label: string;
  onClick?: () => void;
  icon: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      data-active={active}
      className={cx(
        'inline-flex size-9 items-center justify-center rounded-xl text-[color:var(--kr-premium-ink)]',
        'transition-colors hover:bg-[color:var(--kr-surface-ivory)] disabled:opacity-40',
        active && 'bg-[color:var(--kr-deep-emerald)]/12 text-[color:var(--kr-deep-emerald)]',
        className,
      )}
    >
      {icon}
    </button>
  );
}

/* ---------------------------------------------------------------- ImageCard */
export function ImageCard({
  src,
  alt,
  title,
  subtitle,
  badge,
  overlay,
  className,
  children,
  onClick,
  ratio = '4 / 3',
}: {
  src: string;
  alt: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  overlay?: ReactNode;
  className?: string;
  children?: ReactNode;
  onClick?: () => void;
  ratio?: string;
}) {
  return (
    <div
      className={cx(
        'group relative overflow-hidden rounded-3xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] shadow-[var(--kr-shadow-sm)]',
        onClick && 'cursor-pointer kr-card--interactive',
        className,
      )}
      onClick={onClick}
    >
      <div className="relative overflow-hidden" style={{ aspectRatio: ratio }}>
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="size-full object-cover transition-transform duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.06]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/62 via-black/10 to-transparent" />
        {badge ? <div className="absolute left-3 top-3">{badge}</div> : null}
        {title || subtitle ? (
          <div className="absolute inset-x-0 bottom-0 p-4">
            {title ? <p className="kr-h3 text-white text-shadow-hero">{title}</p> : null}
            {subtitle ? <p className="mt-0.5 text-xs font-medium text-white/80">{subtitle}</p> : null}
          </div>
        ) : null}
        {overlay}
      </div>
      {children ? <div className="p-4">{children}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------ AnimatedChart */
/**
 * Thin animated wrapper: children (a chart) slide into place with a mask
 * reveal instead of fading from opacity zero, so data stays visible.
 */
export function AnimatedChart({
  children,
  className,
  height,
}: {
  children: ReactNode;
  className?: string;
  height?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <div
      className={cx('w-full', !reduce && 'kr-mask-up', className)}
      style={height ? { height } : undefined}
    >
      {children}
    </div>
  );
}

/* --------------------------------------------------- FloatingNavigation bar */
export function FloatingNavigation({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('kr-panel-glass flex items-center gap-2 px-2 py-1.5', className)}>{children}</div>;
}

/* -------------------------------------------------------------- Stat pill */
export function StatPill({ label, value, tone = 'plain' }: { label: ReactNode; value: ReactNode; tone?: 'plain' | 'emerald' }) {
  return (
    <div
      className={cx(
        'flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold',
        tone === 'emerald'
          ? 'bg-[color:var(--kr-deep-emerald)]/10 text-[color:var(--kr-deep-emerald)]'
          : 'bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-secondary-text)]',
      )}
    >
      <span>{label}</span>
      <span className="kr-num text-[color:var(--kr-premium-ink)]">{value}</span>
    </div>
  );
}

/* --------------------------------------------------------------- TabBar */
export function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  className,
}: {
  tabs: Array<{ id: T; label: ReactNode; icon?: ReactNode }>;
  active: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div className={cx('no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 pb-1', className)} role="tablist">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cx(
              'relative inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors',
              isActive
                ? 'bg-[color:var(--kr-deep-emerald)] text-white shadow-[var(--kr-shadow-md)]'
                : 'bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-secondary-text)] hover:text-[color:var(--kr-premium-ink)]',
            )}
          >
            {tab.icon}
            <span className="whitespace-nowrap">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
