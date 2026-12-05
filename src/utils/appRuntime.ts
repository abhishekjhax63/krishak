/**
 * Spec Phase 2/18 — Website vs installed application.
 *
 * The spec is explicit: "Do not rely only on screen width or user-agent
 * detection to differentiate the website and application." A mobile browser
 * visiting the normal URL must still see the cinematic website, while the
 * installed PWA / native shell and the dedicated `/app` route must open the
 * application experience directly.
 */

export type AppRuntime = 'web' | 'standalone' | 'native';

interface CapacitorWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
}

/** True inside a packaged Capacitor (Android/iOS) shell. */
export function isNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as CapacitorWindow).Capacitor;
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') return cap.isNativePlatform();
  return typeof cap.getPlatform === 'function' && cap.getPlatform() !== 'web';
}

/** True when running as an installed PWA (standalone / minimal-ui). */
export function isStandaloneRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (iosStandalone) return true;
  if (typeof window.matchMedia !== 'function') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  );
}

export function detectAppRuntime(): AppRuntime {
  if (isNativeRuntime()) return 'native';
  if (isStandaloneRuntime()) return 'standalone';
  return 'web';
}

/** True when the user opened the dedicated `/app` entry route. */
export function isAppRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return path === '/app';
}

/**
 * Decides whether to launch the application experience instead of the
 * cinematic marketing landing page.
 */
export function shouldLaunchAppExperience(): boolean {
  return isAppRoute() || detectAppRuntime() !== 'web';
}
