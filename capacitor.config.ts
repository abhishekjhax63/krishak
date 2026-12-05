/**
 * PHASE 19 — Capacitor Android packaging configuration.
 *
 * The project is a Vite SPA whose production output lives in `dist/`. The
 * packaged Android shell loads that bundle and always opens the application
 * experience (`/app`) rather than the cinematic marketing landing page.
 *
 * Install + scaffold (see the final implementation report for the full list):
 *   npm install --legacy-peer-deps --save @capacitor/core @capacitor/android \
 *     @capacitor/app @capacitor/camera @capacitor/geolocation @capacitor/network \
 *     @capacitor/filesystem @capacitor/share @capacitor/status-bar @capacitor/splash-screen
 *   npm install --legacy-peer-deps --save-dev @capacitor/cli
 *   npm run build && npx cap add android && npx cap sync android
 *
 * `--legacy-peer-deps` is required only because the repository already pins an
 * esbuild/TypeScript combination that conflicts with a transitive peer range.
 *
 * This file is intentionally excluded from the application `tsconfig.json`
 * because it imports types from the Capacitor CLI, which is a build-time tool
 * rather than an application dependency.
 */
import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAPACITOR_SERVER_URL;

const config: CapacitorConfig = {
  appId: 'com.krishak.app',
  appName: 'KRISHAK',
  webDir: 'dist',
  // The release build must target the secure HTTPS production backend — never
  // localhost. Set CAPACITOR_SERVER_URL only for a staging/live reload build.
  server: serverUrl
    ? { url: serverUrl, androidScheme: 'https', cleartext: false }
    : { androidScheme: 'https' },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    // Native splash matches the first frame of the animated web splash: an
    // ivory-white background with the golden bailgari logo, no white flash.
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#FFFFFF',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: false,
    },
    // Light application chrome to match the white, lime-green design system.
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#FFFFFF',
    },
  },
};

export default config;
