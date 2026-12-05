/* ==========================================================================
   PHASE 20 — OFFLINE-FIRST STATUS STRIP
   Displays, across every application screen, the things the spec requires:
   - online / offline status
   - the last successful data update time
   - a cached-data indicator when the network is unavailable
   - a pending synchronisation count
   Nothing here fabricates data: when a value is unknown it is simply omitted.
   ========================================================================== */
import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { cx } from './ui';

export interface AppStatusBarProps {
  isOnline: boolean;
  pendingSyncCount?: number;
  /** ISO timestamp of the last successful remote data update (weather / risk). */
  lastUpdatedAt?: string | null;
  language: 'en' | 'hi';
  className?: string;
}

function formatTime(iso: string, language: 'en' | 'hi'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(language === 'hi' ? 'hi-IN' : 'en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AppStatusBar({
  isOnline,
  pendingSyncCount = 0,
  lastUpdatedAt,
  language,
  className,
}: AppStatusBarProps) {
  const hi = language === 'hi';
  const updatedLabel = lastUpdatedAt ? formatTime(lastUpdatedAt, language) : null;

  return (
    <div
      data-testid="app-status-bar"
      className={cx(
        'mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border px-3.5 py-2 text-[0.7rem] font-semibold',
        isOnline
          ? 'border-[color:var(--kr-app-border)] bg-[color:var(--kr-app-bg-secondary)] text-[color:var(--kr-app-text-secondary)]'
          : 'border-[color:var(--kr-app-warning)]/40 bg-[color:var(--kr-app-warning)]/10 text-[color:var(--kr-app-text)]',
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className={cx(
            'inline-block size-2 rounded-full',
            isOnline ? 'bg-[color:var(--kr-accent-lime)]' : 'bg-[color:var(--kr-app-warning)]',
          )}
        />
        {isOnline ? (
          <Wifi className="size-3.5" aria-hidden />
        ) : (
          <CloudOff className="size-3.5" aria-hidden />
        )}
        {isOnline ? (hi ? 'ऑनलाइन' : 'Online') : hi ? 'ऑफ़लाइन' : 'Offline'}
      </span>

      {updatedLabel ? (
        <>
          <span aria-hidden className="text-[color:var(--kr-app-border)]">
            ·
          </span>
          <span>{hi ? `अंतिम अपडेट ${updatedLabel}` : `Updated ${updatedLabel}`}</span>
        </>
      ) : null}

      {!isOnline ? (
        <>
          <span aria-hidden className="text-[color:var(--kr-app-border)]">
            ·
          </span>
          <span>{hi ? 'सहेजा गया डेटा दिखाया जा रहा है' : 'Showing cached data'}</span>
        </>
      ) : null}

      {pendingSyncCount > 0 ? (
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[color:var(--kr-app-card)] px-2.5 py-1 text-[color:var(--kr-brand-forest)]">
          <RefreshCw className="size-3.5" aria-hidden />
          {hi ? `${pendingSyncCount} सिंक बाकी` : `${pendingSyncCount} pending sync`}
        </span>
      ) : null}
    </div>
  );
}
