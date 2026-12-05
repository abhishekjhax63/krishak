import { BrandMark } from '../BrandMark';

/**
 * The KRISHAK emblem used beside the brand wordmark.
 * Kept light-weight (simple variant, no intro animation) for nav / footer use.
 */
export function LogoMark({ className = '', size = 36 }: { className?: string; size?: number }) {
  return (
    <span className={`inline-flex shrink-0 items-center ${className}`}>
      <BrandMark size={size} animate={false} />
    </span>
  );
}

export function Wordmark({ light = false, showHindi = true }: { light?: boolean; showHindi?: boolean }) {
  return (
    <span className="inline-flex items-center">
      <img
        src="/krishak-logo.svg"
        alt={showHindi ? 'KRISHAK कृषक' : 'KRISHAK'}
        className={`h-11 w-[118px] object-contain sm:w-[148px] ${light ? 'rounded-md bg-white p-1' : ''}`}
        draggable={false}
      />
    </span>
  );
}
