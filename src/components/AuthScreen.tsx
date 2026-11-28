import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Eye, EyeOff, ShieldCheck, Sparkles } from 'lucide-react';
import { auth } from '../services/firebase';
import { AuthLayout, FloatingField, SubmitButton } from './krishak/AuthLayout';
import { landingCopy } from './krishak/landingCopy';

const PROFILE_KEY = 'krishak_user_profile';

/** Persist the signup contact details into the same store the profile editor reads. */
function persistProfile(patch: { email?: string; phone?: string }) {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    const current = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    /* storage unavailable — the account itself is unaffected */
  }
}

interface AuthScreenProps {
  language: 'en' | 'hi';
  initialName?: string;
  onToggleLanguage: () => void;
  onEnterDemoMode: (farmerName: string) => void;
  onNameCaptured?: (farmerName: string) => void;
  onBackHome?: () => void;
}

type Mode = 'login' | 'signup' | 'reset';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AuthScreen: React.FC<AuthScreenProps> = ({
  language,
  initialName = '',
  onToggleLanguage,
  onEnterDemoMode,
  onNameCaptured,
  onBackHome,
}) => {
  const { t } = useTranslation();
  const copy = landingCopy[language];

  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const bilingual = (en: string, hi: string) => (language === 'hi' ? hi : en);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
    setError(null);
    setNotice(null);
  };

  const validate = (): boolean => {
    const e: Record<string, string | undefined> = {};
    if (mode === 'signup' && !name.trim()) {
      e.name = bilingual('Enter your full name.', 'अपना पूरा नाम लिखें।');
    }
    if (!email.trim()) e.email = bilingual('This field is required.', 'यह जानकारी ज़रूरी है।');
    else if (!EMAIL_RE.test(email.trim()))
      e.email = bilingual('Enter a valid email address.', 'सही ईमेल पता लिखें।');

    if (mode === 'signup') {
      const cleanMobile = mobile.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '');
      if (!cleanMobile) e.mobile = bilingual('This field is required.', 'यह जानकारी ज़रूरी है।');
      else if (!/^[6-9]\d{9}$/.test(cleanMobile))
        e.mobile = bilingual(
          'Enter a valid 10-digit Indian mobile number.',
          'सही 10 अंकों का भारतीय मोबाइल नंबर लिखें।'
        );
    }

    if (mode !== 'reset') {
      if (!password) e.password = bilingual('This field is required.', 'यह जानकारी ज़रूरी है।');
      else if (password.length < 6)
        e.password = bilingual('Use at least 6 characters.', 'कम से कम 6 अक्षर रखें।');
    }

    if (mode === 'signup') {
      if (!confirm) e.confirm = bilingual('This field is required.', 'यह जानकारी ज़रूरी है।');
      else if (confirm !== password)
        e.confirm = bilingual('Passwords do not match.', 'पासवर्ड मेल नहीं खाते।');
      if (!terms)
        e.terms = bilingual('Please accept the terms to continue.', 'आगे बढ़ने के लिए नियम स्वीकार करें।');
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleDemoClick = () => {
    setError(null);
    setNotice(null);
    const cleanName = name.trim();
    if (!cleanName) {
      setErrors({ name: bilingual('Enter your name to start.', 'शुरू करने के लिए अपना नाम लिखें।') });
      document.getElementById('auth-name')?.focus();
      return;
    }
    onNameCaptured?.(cleanName);
    onEnterDemoMode(cleanName);
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const cleanName = name.trim();
    if (cleanName) onNameCaptured?.(cleanName);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      if (cleanName && !cred.user.displayName) {
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cleanName = name.trim();
      if (cleanName) onNameCaptured?.(cleanName);

      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setNotice(
          bilingual(
            'Password reset link sent to your email.',
            'पासवर्ड रीसेट लिंक आपके ईमेल पर भेज दिया गया है।'
          )
        );
      } else if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: cleanName });
        await sendEmailVerification(cred.user);
        persistProfile({ email: email.trim(), phone: mobile.trim() });
        setNotice(
          bilingual(
            'Account created! Please check your inbox to verify your email for cloud writes.',
            'खाता बन गया। क्लाउड सिंक के लिए कृपया अपना ईमेल सत्यापित करें।'
          )
        );
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (cleanName && cred.user.displayName !== cleanName) {
          await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          bilingual(
            'Email/Password provider is not enabled in Firebase Console yet. Enter your name above and use Demo Mode or Google Sign-In.',
            'Firebase Console में Email/Password लॉगिन सक्षम नहीं है। कृपया ऊपर अपना नाम भरकर डेमो मोड या Google लॉगिन का उपयोग करें।'
          )
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const eye = (
    <button
      type="button"
      onClick={() => setShowPassword((v) => !v)}
      aria-label={showPassword ? copy.hide : copy.show}
      className="grid size-10 place-items-center text-muted-foreground"
    >
      {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
    </button>
  );

  const title =
    mode === 'login' ? copy.welcome : mode === 'signup' ? copy.joinTitle : bilingual('Reset password.', 'पासवर्ड रीसेट करें।');
  const subtitle =
    mode === 'login'
      ? copy.welcomeSub
      : mode === 'signup'
        ? copy.joinSub
        : bilingual(
            'We will email you a secure link to set a new password.',
            'हम आपको नया पासवर्ड बनाने के लिए सुरक्षित लिंक ईमेल करेंगे।'
          );

  return (
    <AuthLayout language={language} onToggleLanguage={onToggleLanguage} onBackHome={onBackHome ?? (() => {})}>
      <h2 className="text-4xl font-semibold tracking-[-0.04em] text-forest-deep">{title}</h2>
      <p className="mt-3 text-muted-foreground">{subtitle}</p>

      {/* Demo / instant farm preview — the existing zero-account entry path */}
      <button
        type="button"
        data-testid="auth-demo-enter-btn"
        onClick={handleDemoClick}
        className="mt-8 flex w-full items-center justify-center gap-2 rounded-2xl bg-forest-deep px-5 py-3.5 text-sm font-bold text-lime transition-colors hover:bg-emerald hover:text-on-image disabled:opacity-60"
      >
        <ShieldCheck className="size-4" />
        {t('auth.demoModeBtn')}
      </button>

      <div className="my-6 flex items-center gap-3 text-[11px] font-semibold text-muted-foreground">
        <div className="h-px flex-1 bg-border" />
        <span className="flex items-center gap-1.5">
          <Sparkles className="size-3" />
          {language === 'hi' ? 'या क्लाउड खाता' : 'OR CLOUD ACCOUNT'}
        </span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={handleGoogleSignIn}
        className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-input bg-background px-5 py-3 text-sm font-semibold text-forest-deep transition-colors hover:bg-muted disabled:opacity-60"
      >
        <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
        </svg>
        {t('auth.googleSignIn')}
      </button>

      {error && (
        <div className="mt-5 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="mt-5 rounded-2xl bg-secondary px-4 py-3 text-sm text-forest">
          {notice}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-3.5">
        {mode === 'signup' && (
          <FloatingField
            id="auth-name"
            label={copy.name}
            autoComplete="name"
            value={name}
            onChange={(v) => {
              setName(v);
              setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            error={errors.name}
          />
        )}
        <FloatingField
          id="auth-email"
          label={copy.email}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(v) => {
            setEmail(v);
            if (error) setError(null);
            setErrors((prev) => ({ ...prev, email: undefined }));
          }}
          error={errors.email}
        />
        {mode === 'signup' && (
          <FloatingField
            id="auth-mobile"
            label={copy.mobile}
            type="tel"
            autoComplete="tel"
            value={mobile}
            onChange={(v) => {
              setMobile(v);
              setErrors((prev) => ({ ...prev, mobile: undefined }));
            }}
            error={errors.mobile}
          />
        )}
        {mode !== 'reset' && (
          <FloatingField
            id="auth-password"
            label={copy.password}
            type={showPassword ? 'text' : 'password'}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(v) => {
              setPassword(v);
              setErrors((prev) => ({ ...prev, password: undefined }));
            }}
            error={errors.password}
            trailing={eye}
          />
        )}
        {mode === 'signup' && (
          <FloatingField
            id="auth-confirm"
            label={copy.confirm}
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirm}
            onChange={(v) => {
              setConfirm(v);
              setErrors((prev) => ({ ...prev, confirm: undefined }));
            }}
            error={errors.confirm}
          />
        )}

        {mode === 'signup' && (
          <div>
            <label className="flex items-start gap-3 py-1 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={terms}
                onChange={(e) => {
                  setTerms(e.target.checked);
                  setErrors((prev) => ({ ...prev, terms: undefined }));
                }}
                className="mt-0.5 size-4 accent-emerald"
              />
              {copy.agree}
            </label>
            {errors.terms && <p className="px-1 text-sm text-destructive">{errors.terms}</p>}
          </div>
        )}

        {mode === 'login' && (
          <div className="flex items-center justify-between text-sm">
            <label className="flex items-center gap-2 text-muted-foreground">
              <input type="checkbox" className="size-4 accent-emerald" />
              {copy.remember}
            </label>
            <button
              type="button"
              onClick={() => switchMode('reset')}
              className="font-semibold text-emerald"
            >
              {copy.forgot}
            </button>
          </div>
        )}

        <SubmitButton disabled={busy}>
          {mode === 'login' ? copy.signIn : mode === 'signup' ? copy.createMy : bilingual('Send reset link', 'रीसेट लिंक भेजें')}
        </SubmitButton>
      </form>

      <p className="mt-8 text-center text-sm text-muted-foreground">
        {mode === 'signup' ? (
          <>
            {copy.haveAccount}{' '}
            <button type="button" onClick={() => switchMode('login')} className="font-semibold text-emerald">
              {copy.login}
            </button>
          </>
        ) : mode === 'reset' ? (
          <>
            {copy.haveAccount}{' '}
            <button type="button" onClick={() => switchMode('login')} className="font-semibold text-emerald">
              {copy.login}
            </button>
          </>
        ) : (
          <>
            {copy.noAccount}{' '}
            <button type="button" onClick={() => switchMode('signup')} className="font-semibold text-emerald">
              {copy.createAccount}
            </button>
          </>
        )}
      </p>
    </AuthLayout>
  );
};
