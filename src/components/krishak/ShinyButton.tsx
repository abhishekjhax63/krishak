import { motion, useMotionValue, useSpring } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import type { ReactNode, MouseEvent } from 'react';

type Props = {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  variant?: 'primary' | 'glass';
  size?: 'sm' | 'lg';
  arrow?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  dataTestId?: string;
};

/**
 * The reference's signature CTA: glossy gradient surface, travelling shine sweep,
 * magnetic spring hover and a crisp press. Every button keeps its real action —
 * `onClick` / `type="submit"` are forwarded untouched.
 */
export function ShinyButton({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  size = 'lg',
  arrow = true,
  disabled = false,
  className = '',
  ariaLabel,
  dataTestId,
}: Props) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 240, damping: 16 });
  const sy = useSpring(y, { stiffness: 240, damping: 16 });

  const move = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - r.left - r.width / 2) * 0.18);
    y.set((e.clientY - r.top - r.height / 2) * 0.28);
  };

  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      style={{ x: sx, y: sy }}
      onMouseMove={move}
      onMouseLeave={() => {
        x.set(0);
        y.set(0);
      }}
      whileTap={{ scale: 0.95 }}
      className={`group inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-shadow focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald disabled:cursor-not-allowed disabled:opacity-60 ${
        variant === 'primary' ? 'shiny-primary' : 'glass-secondary'
      } ${size === 'lg' ? 'h-13 px-7 text-base' : 'h-10 px-4 text-sm'} ${className}`}
    >
      {children}
      {arrow && (
        <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
      )}
    </motion.button>
  );
}
