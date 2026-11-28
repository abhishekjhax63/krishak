import { KrishakLogo } from '../KrishakLogo';

/**
 * The KRISHAK emblem used beside the brand wordmark.
 * Kept light-weight (simple variant, no intro animation) for nav / footer use.
 */
export function LogoMark({ className = '', size = 36 }: { className?: string; size?: number }) {
  return (
    <span className={`inline-flex shrink-0 items-center ${className}`}>
      <KrishakLogo size={size} variant="simple" animate={false} />
    </span>
  );
}

export function Wordmark({ light = false, showHindi = true }: { light?: boolean; showHindi?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={36} />
      <span className="flex items-baseline gap-1.5">
        <span className={`kr-wordmark text-lg ${light ? 'kr-wordmark--light' : ''}`}>KRISHAK</span>
        {showHindi && (
          <span className={`kr-wordmark__hi text-sm ${light ? 'text-[#f5e3a1]' : 'text-[#0c5138]'}`}>
            कृषक
          </span>
        )}
      </span>
    </span>
  );
}
