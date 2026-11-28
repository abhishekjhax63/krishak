import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCheck,
  CloudRain,
  Droplets,
  Settings,
  ThermometerSun,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABEL,
  type KrishakNotification,
  type NotificationCategory,
  type NotificationPreferences,
} from '../services/notifications';
import { DISASTER_TYPES } from '../utils/disasterIntelligence';
import {
  Chip,
  EmptyState,
  PremiumButton,
  RiskIndicator,
  SectionHeader,
  cx,
  riskLevelFromSeverity,
} from './ui';

const CATEGORY_ICON: Record<NotificationCategory, React.ReactNode> = {
  FLOOD_EXPOSURE: <Waves className="w-4 h-4" />,
  HEAVY_RAINFALL: <CloudRain className="w-4 h-4" />,
  HEAT_RISK: <ThermometerSun className="w-4 h-4" />,
  DROUGHT: <Droplets className="w-4 h-4" />,
  STRONG_WIND: <Wind className="w-4 h-4" />,
  CROP_WEATHER_RISK: <AlertTriangle className="w-4 h-4" />,
  RISK_ESCALATION: <BellRing className="w-4 h-4" />,
  RISK_REPORT_UPDATE: <Bell className="w-4 h-4" />,
};

export interface NotificationCenterProps {
  language: 'en' | 'hi';
  notifications: KrishakNotification[];
  prefs: NotificationPreferences;
  pushPermission: NotificationPermission | 'unsupported';
  onOpenNotification: (n: KrishakNotification) => void;
  onMarkRead: (id: string, isRead: boolean) => void;
  onMarkAllRead: () => void;
  onUpdatePrefs: (prefs: NotificationPreferences) => void;
  onRequestBrowserPush: () => void;
}

function timeAgo(iso: string, hi: boolean): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return hi ? 'अभी' : 'just now';
  if (mins < 60) return hi ? `${mins} मिनट पहले` : `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return hi ? `${hrs} घंटे पहले` : `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return hi ? `${days} दिन पहले` : `${days}d ago`;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  language,
  notifications,
  prefs,
  pushPermission,
  onOpenNotification,
  onMarkRead,
  onMarkAllRead,
  onUpdatePrefs,
  onRequestBrowserPush,
}) => {
  const hi = language === 'hi';
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'alerts' | 'settings'>('alerts');

  const unread = useMemo(() => notifications.filter((n) => !n.isRead), [notifications]);

  const toggleHazard = (id: NotificationPreferences['enabledHazards'][number]) => {
    const has = prefs.enabledHazards.includes(id);
    const next = has ? prefs.enabledHazards.filter((h) => h !== id) : [...prefs.enabledHazards, id];
    onUpdatePrefs({ ...prefs, enabledHazards: next.length > 0 ? next : prefs.enabledHazards });
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={hi ? 'सूचनाएँ' : 'Notifications'}
        data-testid="notification-bell-btn"
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-royal-forest)] transition-colors hover:bg-[color:var(--kr-surface-sunken)]"
      >
        <Bell className="w-5 h-5" />
        {unread.length > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[color:var(--kr-risk-high)] px-1 text-[10px] font-bold text-white">
            {unread.length > 99 ? '99+' : unread.length}
          </span>
        )}
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div className="kr-panel-in kr-panel-glass absolute right-0 top-12 z-50 w-[min(92vw,26rem)] overflow-hidden">
            <div className="border-b border-[color:var(--kr-soft-border)] px-3 pb-3 pt-3">
              <SectionHeader
                icon={<Bell className="size-4" />}
                title={hi ? 'सूचनाएँ' : 'Notifications'}
                action={
                  <div className="flex items-center gap-2">
                    <Chip
                      tone={unread.length > 0 ? 'emerald' : 'neutral'}
                      dot={unread.length > 0 ? 'var(--kr-deep-emerald)' : undefined}
                    >
                      {unread.length} {hi ? 'अपठित' : 'unread'}
                    </Chip>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="rounded-lg p-1 text-[color:var(--kr-secondary-text)] transition-colors hover:bg-[color:var(--kr-surface-ivory)]"
                      aria-label="Close"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                }
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab('alerts')}
                  data-active={tab === 'alerts'}
                  className={cx(
                    'rounded-lg px-2.5 py-1 text-xs font-bold transition-colors',
                    tab === 'alerts'
                      ? 'bg-[color:var(--kr-royal-forest)] text-[color:var(--kr-fresh-lime)]'
                      : 'text-[color:var(--kr-secondary-text)] hover:bg-[color:var(--kr-surface-ivory)]',
                  )}
                >
                  {hi ? 'सूचनाएँ' : 'Alerts'} ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  data-active={tab === 'settings'}
                  className={cx(
                    'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors',
                    tab === 'settings'
                      ? 'bg-[color:var(--kr-royal-forest)] text-[color:var(--kr-fresh-lime)]'
                      : 'text-[color:var(--kr-secondary-text)] hover:bg-[color:var(--kr-surface-ivory)]',
                  )}
                >
                  <Settings className="w-3 h-3" />
                  {hi ? 'सेटिंग' : 'Settings'}
                </button>
              </div>
            </div>

            {tab === 'alerts' ? (
              <div className="max-h-[62vh] overflow-y-auto">
                <div className="flex items-center justify-end px-3 py-2">
                  <PremiumButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={<CheckCheck className="w-3 h-3" />}
                    onClick={onMarkAllRead}
                    data-testid="notification-mark-all-read"
                  >
                    {hi ? 'सभी पढ़ा' : 'Mark all read'}
                  </PremiumButton>
                </div>

                {notifications.length === 0 ? (
                  <EmptyState
                    className="m-3"
                    icon={<Bell className="size-6" />}
                    title={
                      hi
                        ? 'अभी कोई चेतावनी नहीं। जोखिम बढ़ने पर स्वतः सूचना मिलेगी।'
                        : 'No alerts yet. You will be notified automatically when risk rises.'
                    }
                  />
                ) : (
                  <ul className="kr-stagger divide-y divide-[color:var(--kr-soft-border)]">
                    {notifications.map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenNotification(n);
                            onMarkRead(n.id, true);
                            setOpen(false);
                          }}
                          data-testid={`notification-item-${n.id}`}
                          className={cx(
                            'flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-[color:var(--kr-surface-ivory)]',
                            !n.isRead && 'bg-[color:var(--kr-surface-sunken)]',
                          )}
                        >
                          <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[color:var(--kr-surface-sunken)] text-[color:var(--kr-secondary-text)]">
                            {CATEGORY_ICON[n.category]}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <RiskIndicator level={riskLevelFromSeverity(n.severity)} size="sm" />
                              <span className="truncate text-xs font-bold text-[color:var(--kr-premium-ink)]">
                                {hi ? n.titleHi : n.titleEn}
                              </span>
                              {n.isDemo && (
                                <Chip tone="gold" className="shrink-0">
                                  DEMO
                                </Chip>
                              )}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-[color:var(--kr-secondary-text)]">
                              {hi ? n.messageHi : n.messageEn}
                            </span>
                            <span className="mt-1 flex items-center gap-2 text-[10px] text-[color:var(--kr-secondary-text)]">
                              <span className="font-semibold">{CATEGORY_LABEL[n.category][hi ? 'hi' : 'en']}</span>
                              <span>· {n.farmName}</span>
                              <span>· {timeAgo(n.createdAt, hi)}</span>
                            </span>
                          </span>
                          {!n.isRead && (
                            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[color:var(--kr-deep-emerald)]" />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="kr-stagger max-h-[62vh] space-y-3 overflow-y-auto p-3">
                <div>
                  <p className="text-[11px] font-bold text-[color:var(--kr-premium-ink)]">
                    {hi ? 'खतरे' : 'Hazard types'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {DISASTER_TYPES.map((meta) => {
                      const on = prefs.enabledHazards.includes(meta.id);
                      return (
                        <button
                          key={meta.id}
                          type="button"
                          onClick={() => toggleHazard(meta.id)}
                          data-active={on}
                          className={cx(
                            'rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors',
                            on
                              ? 'bg-[color:var(--kr-royal-forest)] text-[color:var(--kr-fresh-lime)]'
                              : 'border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-secondary-text)] hover:bg-[color:var(--kr-surface-sunken)]',
                          )}
                        >
                          {hi ? meta.labelHi : meta.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[color:var(--kr-premium-ink)]">
                  {hi ? 'न्यूनतम गंभीरता' : 'Minimum severity'}
                  <select
                    value={prefs.minSeverity}
                    onChange={(e) =>
                      onUpdatePrefs({
                        ...prefs,
                        minSeverity: e.target.value as NotificationPreferences['minSeverity'],
                      })
                    }
                    className="rounded-lg border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-2 py-1 text-xs font-semibold text-[color:var(--kr-premium-ink)] focus:outline-none focus:ring-2 focus:ring-[color:var(--kr-deep-emerald)]"
                  >
                    <option value="MODERATE">{hi ? 'मध्यम' : 'Moderate'}</option>
                    <option value="HIGH">{hi ? 'उच्च' : 'High'}</option>
                    <option value="SEVERE">{hi ? 'गंभीर' : 'Severe'}</option>
                  </select>
                </label>

                <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[color:var(--kr-premium-ink)]">
                  {hi ? 'इन-ऐप सूचनाएँ' : 'In-app notifications'}
                  <input
                    type="checkbox"
                    checked={prefs.inAppEnabled}
                    onChange={(e) => onUpdatePrefs({ ...prefs, inAppEnabled: e.target.checked })}
                    className="h-4 w-4 accent-[color:var(--kr-deep-emerald)]"
                  />
                </label>

                <div className="rounded-xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-2.5">
                  <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[color:var(--kr-premium-ink)]">
                    {hi ? 'ब्राउज़र पुश' : 'Browser push'}
                    <input
                      type="checkbox"
                      checked={prefs.browserPushEnabled}
                      onChange={(e) => {
                        const next = e.target.checked;
                        onUpdatePrefs({ ...prefs, browserPushEnabled: next });
                        if (next && pushPermission !== 'granted') onRequestBrowserPush();
                      }}
                      className="h-4 w-4 accent-[color:var(--kr-deep-emerald)]"
                    />
                  </label>
                  <p className="mt-1 text-[10px] text-[color:var(--kr-secondary-text)]">
                    {pushPermission === 'unsupported'
                      ? hi
                        ? 'इस ब्राउज़र में पुश समर्थित नहीं है।'
                        : 'Push is not supported in this browser.'
                      : pushPermission === 'denied'
                        ? hi
                          ? 'ब्राउज़र ने पुश अनुमति अस्वीकार कर दी है।'
                          : 'Browser notification permission is denied.'
                        : pushPermission === 'granted'
                          ? hi
                            ? 'अनुमति दी गई — गंभीर चेतावनियाँ ब्राउज़र में भी दिखेंगी।'
                            : 'Permission granted — critical alerts also appear in the browser.'
                          : hi
                            ? 'पुश सक्षम करने पर अनुमति माँगी जाएगी।'
                            : 'Enabling push will request permission.'}
                  </p>
                </div>

                <div className="rounded-xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-2.5">
                  <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[color:var(--kr-premium-ink)]">
                    {hi ? 'शांत घंटे' : 'Quiet hours'}
                    <input
                      type="checkbox"
                      checked={prefs.quietHoursEnabled}
                      onChange={(e) => onUpdatePrefs({ ...prefs, quietHoursEnabled: e.target.checked })}
                      className="h-4 w-4 accent-[color:var(--kr-deep-emerald)]"
                    />
                  </label>
                  {prefs.quietHoursEnabled && (
                    <div className="mt-2 flex items-center gap-2 text-xs">
                      <input
                        type="time"
                        value={prefs.quietHoursStart}
                        onChange={(e) => onUpdatePrefs({ ...prefs, quietHoursStart: e.target.value })}
                        className="rounded-lg border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-2 py-1 text-[color:var(--kr-premium-ink)] focus:outline-none focus:ring-2 focus:ring-[color:var(--kr-deep-emerald)]"
                      />
                      <span className="text-[color:var(--kr-secondary-text)]">→</span>
                      <input
                        type="time"
                        value={prefs.quietHoursEnd}
                        onChange={(e) => onUpdatePrefs({ ...prefs, quietHoursEnd: e.target.value })}
                        className="rounded-lg border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-2 py-1 text-[color:var(--kr-premium-ink)] focus:outline-none focus:ring-2 focus:ring-[color:var(--kr-deep-emerald)]"
                      />
                    </div>
                  )}
                  <p className="mt-1 text-[10px] text-[color:var(--kr-secondary-text)]">
                    {hi
                      ? 'गंभीर (SEVERE) चेतावनियाँ शांत घंटों में भी भेजी जाती हैं।'
                      : 'SEVERE alerts are still delivered during quiet hours.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
