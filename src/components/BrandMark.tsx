import { motion, useReducedMotion } from 'motion/react';

interface BrandMarkProps {
  size?: number;
  animate?: boolean;
  interactive?: boolean;
  className?: string;
}

export function BrandMark({
  size = 40,
  animate = true,
  interactive = true,
  className = '',
}: BrandMarkProps) {
  const reduced = useReducedMotion();

  return (
    <motion.img
      src="/krishak-mark.svg"
      alt="Krishak"
      draggable={false}
      className={`shrink-0 object-contain ${className}`}
      style={{ width: size, height: size, transformPerspective: 700 }}
      initial={animate && !reduced ? { scale: 0.9 } : false}
      animate={{ scale: 1 }}
      whileHover={interactive && !reduced ? { rotate: -2, scale: 1.04 } : undefined}
      whileTap={interactive && !reduced ? { scale: 0.97 } : undefined}
      transition={{ type: 'spring', stiffness: 220, damping: 18 }}
    />
  );
}
