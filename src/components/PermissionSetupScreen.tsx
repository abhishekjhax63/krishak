import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Loader2,
  MapPin,
  Mic,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

type PermissionStatus = 'unknown' | 'requesting' | 'granted' | 'denied' | 'unsupported' | 'error';

interface PermissionSetupScreenProps {
  language: 'en' | 'hi';
  onClose: () => void;
}

/** localStorage flag so the setup sheet only appears on first entry. */
export const PERMISSION_SETUP_FLAG = 'krishak_permissions_setup_v1';

const COPY = {
  en: {
    eyebrow: 'One-time setup',
    title: 'Enable KRISHAK intelligence',
    subtitle:
      'KRISHAK uses your location for local weather and land mapping, and your microphone for the Hindi/English voice assistant. Both are optional — you can enable them later.',
    locationTitle: 'Location Access',
    locationDesc:
      'Allow KRISHAK to locate your farm, display local weather and help you mark your agricultural land.',
    micTitle: 'Microphone Access',
    micDesc:
      'Allow KRISHAK to understand your voice and provide agricultural assistance in Hindi and English.',
    enableLocation: 'Enable Location',
    enableMic: 'Enable Microphone',
    enableAll: 'Enable Permissions',
    skip: 'Skip for Now',
    granted: 'Enabled',
    denied: 'Blocked',
    requesting: 'Requesting…',
    unsupported: 'Not supported',
    retry: 'Try again',
    close: 'Close',
    done: 'Continue to dashboard',
    recoveryTitle: 'Permission blocked',
    locationRecovery:
      'Open your browser site settings (lock icon in the address bar) and set Location to “Allow”, then tap Try again.',
    micRecovery:
      'Open your browser site settings (lock icon in the address bar) and set Microphone to “Allow”, then tap Try again.',
    secureNote:
      'Permissions require a secure HTTPS connection (the deployed KRISHAK site). On the Android app they use the native system dialogs.',
  },
  hi: {
    eyebrow: 'एक बार की सेटअप',
    title: 'KRISHAK इंटेलिजेंस चालू करें',
    subtitle:
      'KRISHAK आपके स्थान का उपयोग स्थानीय मौसम और भूमि मैपिंग के लिए, तथा माइक्रोफ़ोन का उपयोग हिंदी/अंग्रेज़ी वॉइस असिस्टेंट के लिए करता है। दोनों वैकल्पिक हैं — बाद में भी चालू कर सकते हैं।',
    locationTitle: 'स्थान की अनुमति',
    locationDesc:
      'KRISHAK को आपके खेत का पता लगाने, स्थानीय मौसम दिखाने और कृषि भूमि चिह्नित करने की अनुमति दें।',
    micTitle: 'माइक्रोफ़ोन की अनुमति',
    micDesc:
      'KRISHAK को आपकी आवाज़ समझने और हिंदी व अंग्रेज़ी में कृषि सहायता देने की अनुमति दें।',
    enableLocation: 'स्थान चालू करें',
    enableMic: 'माइक्रोफ़ोन चालू करें',
    enableAll: 'अनुमतियाँ चालू करें',
    skip: 'अभी छोड़ें',
    granted: 'चालू',
    denied: 'अवरुद्ध',
    requesting: 'अनुरोध हो रहा है…',
    unsupported: 'समर्थित नहीं',
    retry: 'फिर प्रयास करें',
    close: 'बंद करें',
    done: 'डैशबोर्ड पर जाएँ',
    recoveryTitle: 'अनुमति अवरुद्ध है',
    locationRecovery:
      'अपने ब्राउज़र की साइट सेटिंग्स (पता बार में ताला आइकन) खोलें, Location को “Allow” पर सेट करें, फिर पुनः प्रयास करें।',
    micRecovery:
      'अपने ब्राउज़र की साइट सेटिंग्स (पता बार में ताला आइकन) खोलें, Microphone को “Allow” पर सेट करें, फिर पुनः प्रयास करें।',
    secureNote:
      'अनुमतियों के लिए सुरक्षित HTTPS कनेक्शन आवश्यक है (तैनात KRISHAK साइट)। Android ऐप में ये मूल सिस्टम डायलॉग के ज़रिए मिलती हैं।',
  },
} as const;

/** Reads the current geolocation permission without triggering a prompt. */
async function readPermissionState(name: 'geolocation' | 'microphone'): Promise<PermissionStatus> {
  try {
    if (typeof navigator === 'undefined' || !('permissions' in navigator)) return 'unknown';
    const result = await navigator.permissions.query({ name: name as PermissionName });
    if (result.state === 'granted') return 'granted';
    if (result.state === 'denied') return 'denied';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

const PermissionSetupScreen: React.FC<PermissionSetupScreenProps> = ({ language, onClose }) => {
  const copy = COPY[language];

  const [locationStatus, setLocationStatus] = useState<PermissionStatus>('unknown');
  const [micStatus, setMicStatus] = useState<PermissionStatus>('unknown');

  const locationSupported = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const micSupported =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function';

  // Never re-prompt when permissions are already granted (spec §5).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loc, mic] = await Promise.all([
        readPermissionState('geolocation'),
        readPermissionState('microphone'),
      ]);
      if (cancelled) return;
      setLocationStatus(loc);
      setMicStatus(mic);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const requestLocation = useCallback(async (): Promise<void> => {
    if (!locationSupported) {
      setLocationStatus('unsupported');
      return;
    }
    setLocationStatus((prev) => (prev === 'granted' ? prev : 'requesting'));
    await new Promise<void>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        () => {
          setLocationStatus('granted');
          resolve();
        },
        (err) => {
          setLocationStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error');
          resolve();
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    });
  }, [locationSupported]);

  const requestMicrophone = useCallback(async (): Promise<void> => {
    if (!micSupported) {
      setMicStatus('unsupported');
      return;
    }
    setMicStatus((prev) => (prev === 'granted' ? prev : 'requesting'));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Only needed to unlock the permission — never keep recording (spec §5).
      stream.getTracks().forEach((track) => track.stop());
      setMicStatus('granted');
    } catch (err) {
      const name = (err as DOMException)?.name;
      setMicStatus(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error');
    }
  }, [micSupported]);

  const requestAll = useCallback(async (): Promise<void> => {
    await Promise.all([requestLocation(), requestMicrophone()]);
  }, [requestLocation, requestMicrophone]);

  const bothGranted = useMemo(
    () => locationStatus === 'granted' && micStatus === 'granted',
    [locationStatus, micStatus],
  );

  const handleClose = useCallback(() => {
    try {
      window.localStorage.setItem(PERMISSION_SETUP_FLAG, '1');
    } catch {
      /* storage unavailable — the sheet simply reappears next session */
    }
    onClose();
  }, [onClose]);

  const statusPill = (status: PermissionStatus) => {
    if (status === 'granted') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[color:var(--kr-fresh-lime)]/25 px-2.5 py-1 text-[11px] font-bold text-[color:var(--kr-deep-emerald)]">
          <Check className="size-3" /> {copy.granted}
        </span>
      );
    }
    if (status === 'denied') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-bold text-red-700">
          <AlertCircle className="size-3" /> {copy.denied}
        </span>
      );
    }
    if (status === 'requesting') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-black/5 px-2.5 py-1 text-[11px] font-bold text-[color:var(--kr-secondary-text)]">
          <Loader2 className="size-3 animate-spin" /> {copy.requesting}
        </span>
      );
    }
    if (status === 'unsupported') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-black/5 px-2.5 py-1 text-[11px] font-bold text-[color:var(--kr-secondary-text)]">
          {copy.unsupported}
        </span>
      );
    }
    return null;
  };

  const card = (
    key: 'location' | 'mic',
    icon: React.ReactNode,
    title: string,
    desc: string,
    status: PermissionStatus,
    buttonLabel: string,
    onRequest: () => void,
    recovery: string,
    supported: boolean,
  ) => {
    const busy = status === 'requesting';
    const granted = status === 'granted';
    return (
      <div
        key={key}
        className="flex flex-col rounded-[1.5rem] border border-[color:var(--kr-soft-border)] bg-white p-6 shadow-[var(--kr-shadow-sm)]"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-[color:var(--kr-brand-forest)] text-[color:var(--kr-fresh-lime)]">
            {icon}
          </span>
          {statusPill(status)}
        </div>
        <h3 className="mt-4 text-base font-extrabold text-[color:var(--kr-premium-ink)]">{title}</h3>
        <p className="mt-2 flex-1 text-sm leading-relaxed text-[color:var(--kr-secondary-text)]">
          {desc}
        </p>

        {status === 'denied' && (
          <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-3 text-[11px] leading-relaxed text-red-800">
            <p className="font-bold">{copy.recoveryTitle}</p>
            <p className="mt-1">{recovery}</p>
          </div>
        )}

        <button
          type="button"
          onClick={onRequest}
          disabled={busy || granted || !supported}
          className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[color:var(--kr-brand-forest)] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[color:var(--kr-royal-forest)] disabled:cursor-not-allowed disabled:opacity-55"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : granted ? <Check className="size-4" /> : null}
          {status === 'denied' || status === 'error' ? copy.retry : buttonLabel}
        </button>
      </div>
    );
  };

  return (
    <AnimatePresence>
      <motion.div
        key="permission-setup"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[120] flex items-end justify-center overflow-y-auto bg-[color:var(--kr-royal-forest)]/60 p-3 backdrop-blur-md sm:items-center sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-label={copy.title}
      >
        <motion.div
          initial={{ opacity: 0, y: 28, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          className="relative w-full max-w-3xl overflow-hidden rounded-[1.75rem] border border-white/60 bg-[color:var(--kr-app-bg)] shadow-[var(--kr-shadow-lg)]"
        >
          <button
            type="button"
            onClick={handleClose}
            aria-label={copy.close}
            className="absolute right-4 top-4 z-10 inline-flex size-9 items-center justify-center rounded-xl border border-[color:var(--kr-soft-border)] bg-white/90 text-[color:var(--kr-secondary-text)] transition-colors hover:text-[color:var(--kr-premium-ink)]"
          >
            <X className="size-4" />
          </button>

          {/* Header */}
          <div className="relative overflow-hidden rounded-t-[1.75rem] bg-[color:var(--kr-brand-forest)] px-6 py-7 sm:px-8">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-[color:var(--kr-fresh-lime)]/20 blur-2xl"
            />
            <p className="kr-eyebrow inline-flex items-center gap-2 text-[color:var(--kr-fresh-lime)]">
              <Sparkles className="size-3.5" /> {copy.eyebrow}
            </p>
            <h2 className="mt-2 text-xl font-extrabold text-white sm:text-2xl">{copy.title}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/80">{copy.subtitle}</p>
          </div>

          {/* Cards */}
          <div className="grid gap-4 p-6 sm:grid-cols-2 sm:p-8">
            {card(
              'location',
              <MapPin className="size-6" />,
              copy.locationTitle,
              copy.locationDesc,
              locationStatus,
              copy.enableLocation,
              requestLocation,
              copy.locationRecovery,
              locationSupported,
            )}
            {card(
              'mic',
              <Mic className="size-6" />,
              copy.micTitle,
              copy.micDesc,
              micStatus,
              copy.enableMic,
              requestMicrophone,
              copy.micRecovery,
              micSupported,
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-col gap-3 border-t border-[color:var(--kr-soft-border)] px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[color:var(--kr-secondary-text)]">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
              {copy.secureNote}
            </p>
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl border border-[color:var(--kr-soft-border)] bg-white px-4 py-2.5 text-sm font-bold text-[color:var(--kr-secondary-text)] transition-colors hover:text-[color:var(--kr-premium-ink)]"
              >
                {copy.skip}
              </button>
              <button
                type="button"
                onClick={() => (bothGranted ? handleClose() : requestAll())}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[color:var(--kr-color-lime)] px-5 py-2.5 text-sm font-extrabold text-[color:var(--kr-royal-forest)] shadow-[var(--kr-shadow-sm)] transition-transform hover:scale-[1.01]"
              >
                {bothGranted ? <Check className="size-4" /> : <Sparkles className="size-4" />}
                {bothGranted ? copy.done : copy.enableAll}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default PermissionSetupScreen;
