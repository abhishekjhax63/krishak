/* ==========================================================================
   PHASE 2 — APPLICATION SHELL
   Premium collapsible desktop sidebar, floating glass topbar, compact mobile
   header, bottom navigation and an organised "More" sheet.
   Navigation reuses the existing NavTab ids — no non-functional links.
   ========================================================================== */
import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  MapPin,
  Menu,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { cx } from './ui';
import type { NavTab } from './DashboardView';

export interface ShellNavItem {
  id: NavTab;
  label: string;
  icon: ReactNode;
}

export interface ShellNavGroup {
  id: string;
  label: string;
  items: ShellNavItem[];
}

/* --------------------------------------------------------------- Sidebar */
export function AppSidebar({
  groups,
  activeTab,
  onNavigate,
  collapsed,
  onToggleCollapsed,
  onBrandClick,
  language,
}: {
  groups: ShellNavGroup[];
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onBrandClick: () => void;
  language: 'en' | 'hi';
}) {
  const reduce = useReducedMotion();
  const width = collapsed ? 'var(--kr-shell-sidebar-collapsed)' : 'var(--kr-shell-sidebar)';

  return (
    <motion.aside
      aria-label={language === 'hi' ? 'मुख्य नेविगेशन' : 'Primary navigation'}
      className="kr-sidebar hidden lg:flex fixed inset-y-0 left-0 z-40 flex-col"
      animate={{ width }}
      initial={false}
      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 30 }}
      style={{ width }}
    >
      {/* Brand — the full lockup when expanded, emblem when collapsed */}
      <div className={cx('flex items-center gap-2.5 px-4 pt-5 pb-4', collapsed && 'justify-center px-2')}>
        <button
          type="button"
          onClick={onBrandClick}
          className="flex min-w-0 items-center gap-2.5"
          aria-label={language === 'hi' ? 'कृषक' : 'KRISHAK'}
        >
          {collapsed ? (
            <BrandMark size={34} animate />
          ) : (
            <img src="/krishak-logo.svg" alt="" className="h-auto w-[174px] object-contain" draggable={false} />
          )}
        </button>
      </div>

      {/* Grouped, scrollable navigation */}
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((group) => (
          <div key={group.id} className="mb-4">
            {!collapsed && <p className="kr-eyebrow px-3 pb-1.5">{group.label}</p>}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      data-active={isActive}
                      aria-current={isActive ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      className={cx(
                        'kr-sidebar-item',
                        collapsed && 'justify-center px-0',
                      )}
                    >
                      <span className={cx('inline-flex size-5 shrink-0 items-center justify-center', isActive && 'text-[color:var(--kr-brand-forest)]')}>
                        {item.icon}
                      </span>
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cx('border-t border-[color:var(--kr-soft-border)] p-3', collapsed && 'flex justify-center')}>
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-xl px-2.5 text-xs font-semibold text-[color:var(--kr-secondary-text)] hover:bg-[color:var(--kr-deep-emerald)]/8 hover:text-[color:var(--kr-premium-ink)]"
        >
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
          {!collapsed && <span>{language === 'hi' ? 'छोटा करें' : 'Collapse'}</span>}
        </button>
      </div>
    </motion.aside>
  );
}

/* ---------------------------------------------------------------- Topbar */
export function AppTopbar({
  title,
  breadcrumb,
  actions,
  landSelector,
  mobileMenuButton,
}: {
  title: string;
  breadcrumb: string[];
  actions: ReactNode;
  landSelector?: ReactNode;
  mobileMenuButton?: ReactNode;
}) {
  return (
    <header className="hidden lg:block sticky top-0 z-30 bg-[color:var(--kr-warm-ivory)]/80 backdrop-blur-xl border-b border-[color:var(--kr-soft-border)]">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
        {mobileMenuButton}
        <div className="min-w-0 flex-1">
          <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-[0.7rem] font-medium text-[color:var(--kr-secondary-text)]">
            {breadcrumb.map((crumb, i) => (
              <span key={`${crumb}-${i}`} className="flex items-center gap-1.5">
                {i > 0 && <ChevronRight className="size-3 opacity-60" aria-hidden />}
                <span className={i === breadcrumb.length - 1 ? 'text-[color:var(--kr-premium-ink)]' : ''}>{crumb}</span>
              </span>
            ))}
          </nav>
          <h1 className="kr-h2 truncate">{title}</h1>
        </div>

        {landSelector ? <div className="hidden md:block w-56 shrink-0">{landSelector}</div> : null}
        <div className="flex items-center gap-2 shrink-0">{actions}</div>
      </div>
    </header>
  );
}

/* ----------------------------------------------------- Mobile compact header */
export function MobileHeader({
  onOpenMenu,
  onBrandClick,
  language,
  landSelector,
  actions,
}: {
  onOpenMenu: () => void;
  onBrandClick: () => void;
  language: 'en' | 'hi';
  landSelector?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <header className="lg:hidden sticky top-0 z-30 bg-[color:var(--kr-warm-ivory)]/85 backdrop-blur-xl border-b border-[color:var(--kr-soft-border)] pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center gap-2.5 px-3">
        <button type="button" onClick={onBrandClick} className="flex items-center" aria-label={language === 'hi' ? 'कृषक' : 'KRISHAK'}>
          <img src="/krishak-logo.svg" alt="" className="h-9 w-[96px] object-contain" draggable={false} />
        </button>
        {landSelector ? <div className="min-w-0 flex-1">{landSelector}</div> : <div className="flex-1" />}
        <div className="flex items-center gap-1.5 shrink-0">{actions}</div>
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={language === 'hi' ? 'सभी मॉड्यूल' : 'All modules'}
          data-testid="more-modules-btn"
          className="inline-flex size-9 items-center justify-center rounded-xl border border-[color:var(--kr-soft-border)] bg-white text-[color:var(--kr-premium-ink)]"
        >
          <Menu className="size-5" />
        </button>
      </div>
    </header>
  );
}

/* ------------------------------------------------------- Bottom navigation */
/* Phase 6 — premium floating bottom bar with a lime-green sliding pill.
   Primary destinations are Home / My Farm / Crop Scan / Risk, followed by a
   "More" tab that opens the existing module sheet. The bar floats above the
   device safe area and never covers page content (the shell reserves pb). */
export function MobileBottomNav({
  items,
  activeTab,
  onNavigate,
  onMore,
  moreLabel = 'More',
  moreActive = false,
}: {
  items: ShellNavItem[];
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  onMore?: () => void;
  moreLabel?: string;
  moreActive?: boolean;
}) {
  const reduce = useReducedMotion();
  const total = items.length + (onMore ? 1 : 0);
  const pillTransition = reduce
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.7 };

  const renderTab = (
    key: string,
    isActive: boolean,
    label: string,
    icon: ReactNode,
    onClick: () => void,
    extra?: { 'aria-haspopup'?: 'dialog'; 'data-testid'?: string },
  ) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      data-active={isActive}
      aria-current={isActive ? 'page' : undefined}
      {...extra}
      className={cx(
        'kr-tab relative flex min-h-[52px] flex-col items-center justify-center rounded-2xl px-1 text-[10px] font-bold transition-colors',
        isActive ? 'text-[color:var(--kr-brand-forest)]' : 'text-[color:var(--kr-app-text-secondary)]',
      )}
    >
      {isActive && (
        <motion.span
          layoutId="kr-tab-pill"
          aria-hidden
          className="absolute inset-x-0.5 inset-y-0 z-0 rounded-2xl bg-[color:var(--kr-accent-lime)]/22 ring-1 ring-[color:var(--kr-accent-lime)]/45"
          transition={pillTransition}
        />
      )}
      <span className="kr-tab-icon relative z-10 inline-flex size-9 items-center justify-center rounded-full">
        {icon}
      </span>
      <span className="relative z-10 mt-0.5 whitespace-nowrap">{label}</span>
    </button>
  );

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]"
    >
      <div
        className="mx-auto grid max-w-md items-center gap-0.5 rounded-3xl border border-[color:var(--kr-app-border)] bg-white/92 px-1.5 py-1.5 backdrop-blur-xl shadow-[0_18px_44px_-20px_rgba(16,61,45,0.5)]"
        style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
      >
        {items.map((tab) =>
          renderTab(tab.id, activeTab === tab.id && !moreActive, tab.label, tab.icon, () => onNavigate(tab.id)),
        )}
        {onMore
          ? renderTab('__more', moreActive, moreLabel, <LayoutGrid className="w-5 h-5" />, onMore, {
              'aria-haspopup': 'dialog',
              'data-testid': 'bottom-nav-more',
            })
          : null}
      </div>
    </nav>
  );
}

/* --------------------------------------------------------------- More sheet */
export function MoreSheet({
  open,
  onClose,
  groups,
  activeTab,
  onNavigate,
  language,
  utility,
}: {
  open: boolean;
  onClose: () => void;
  groups: ShellNavGroup[];
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  language: 'en' | 'hi';
  utility?: ReactNode;
}) {
  const allItems = groups.flatMap((g) => g.items);
  return (
    <AnimatePresence>
      {open && (
        <div
          className="lg:hidden fixed inset-0 z-[60] flex items-end bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={language === 'hi' ? 'सभी मॉड्यूल' : 'All modules'}
        >
          <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            className="relative w-full max-w-md mx-auto rounded-t-3xl border-t border-white/60 bg-[color:var(--kr-warm-ivory)]/97 backdrop-blur-2xl shadow-2xl max-h-[82vh] overflow-y-auto pb-[env(safe-area-inset-bottom)]"
          >
            <div className="flex items-center justify-between px-5 pt-5 pb-3">
              <h2 className="kr-h3">{language === 'hi' ? 'सभी मॉड्यूल' : 'All modules'}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={language === 'hi' ? 'बंद करें' : 'Close'}
                className="inline-flex size-9 items-center justify-center rounded-xl border border-[color:var(--kr-soft-border)] bg-white text-[color:var(--kr-premium-ink)]"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="px-5 pb-4">
              {groups.map((group) => (
                <div key={group.id} className="mb-4">
                  <p className="kr-eyebrow mb-2">{group.label}</p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {group.items.map((item) => {
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onNavigate(item.id);
                            onClose();
                          }}
                          aria-current={isActive ? 'page' : undefined}
                          className={cx(
                            'flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3.5 text-center text-[11px] font-semibold transition-colors',
                            isActive
                              ? 'border-[color:var(--kr-deep-emerald)] bg-[color:var(--kr-deep-emerald)]/10 text-[color:var(--kr-premium-ink)]'
                              : 'border-[color:var(--kr-soft-border)] bg-white text-[color:var(--kr-secondary-text)]',
                          )}
                        >
                          <span
                            className={cx(
                              'inline-flex size-9 items-center justify-center rounded-full',
                              isActive ? 'bg-[color:var(--kr-deep-emerald)] text-white' : 'bg-[color:var(--kr-surface-sunken)] text-[color:var(--kr-premium-ink)]',
                            )}
                          >
                            {item.icon}
                          </span>
                          <span className="leading-tight">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {allItems.length === 0 && (
                <p className="kr-body text-center">{language === 'hi' ? 'कोई मॉड्यूल उपलब्ध नहीं' : 'No modules available'}</p>
              )}
            </div>

            {utility ? (
              <div className="flex items-center gap-2 border-t border-[color:var(--kr-soft-border)] px-5 py-4">
                {utility}
              </div>
            ) : null}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------ Land selector (shared) */
export function LandSelector({
  farms,
  activeFarmId,
  onSelect,
  language,
  compact = false,
}: {
  farms: Array<{ id: string; farmName: string; village: string }>;
  activeFarmId: string;
  onSelect: (id: string) => void;
  language: 'en' | 'hi';
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const active = farms.find((f) => f.id === activeFarmId);

  if (!farms.length) return null;

  if (compact) {
    return (
      <label className="flex min-w-0 items-center gap-1.5">
        <MapPin className="size-4 shrink-0 text-[color:var(--kr-deep-emerald)]" aria-hidden />
        <select
          aria-label={language === 'hi' ? 'सक्रिय भूखंड चुनें' : 'Select active land parcel'}
          data-testid="active-land-selector"
          value={activeFarmId}
          onChange={(e) => onSelect(e.target.value)}
          className="w-full min-w-0 truncate rounded-xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-2.5 py-1.5 text-xs font-semibold text-[color:var(--kr-premium-ink)] focus:outline-none focus:ring-2 focus:ring-[color:var(--kr-deep-emerald)]"
        >
          {farms.map((f) => (
            <option key={f.id} value={f.id}>
              {f.farmName} · {f.village}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="active-land-selector"
        className="kr-field flex items-center justify-between gap-2 !py-2 text-left"
      >
        <span className="flex min-w-0 items-center gap-2">
          <MapPin className="size-4 shrink-0 text-[color:var(--kr-deep-emerald)]" aria-hidden />
          <span className="min-w-0">
            <span className="block truncate text-xs font-bold text-[color:var(--kr-premium-ink)]">{active?.farmName}</span>
            <span className="block truncate text-[0.65rem] text-[color:var(--kr-secondary-text)]">{active?.village}</span>
          </span>
        </span>
        <ChevronDown className={cx('size-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <button type="button" className="fixed inset-0 z-10" aria-label="Close" onClick={() => setOpen(false)} />
            <motion.ul
              role="listbox"
              initial={{ opacity: 1, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ y: -6 }}
              className="kr-panel-glass absolute right-0 z-20 mt-1 max-h-72 w-64 overflow-y-auto p-1"
            >
              {farms.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={f.id === activeFarmId}
                    onClick={() => {
                      onSelect(f.id);
                      setOpen(false);
                    }}
                    className={cx(
                      'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors',
                      f.id === activeFarmId
                        ? 'bg-[color:var(--kr-deep-emerald)]/10 text-[color:var(--kr-deep-emerald)]'
                        : 'text-[color:var(--kr-premium-ink)] hover:bg-[color:var(--kr-surface-ivory)]',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{f.farmName}</span>
                      <span className="block truncate text-[0.65rem] font-medium text-[color:var(--kr-secondary-text)]">{f.village}</span>
                    </span>
                  </button>
                </li>
              ))}
            </motion.ul>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------- Icon helper export */
