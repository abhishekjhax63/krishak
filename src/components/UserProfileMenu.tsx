import React, { useEffect, useRef, useState } from 'react';
import { updateEmail, updateProfile, type User } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Camera,
  CheckCircle2,
  LogOut,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { db } from '../services/firebase';
import { PremiumButton } from './ui';

export interface SavedProfile {
  name: string;
  photoUrl: string;
}

interface UserProfileMenuProps {
  open: boolean;
  language: 'en' | 'hi';
  user: User | null;
  isDemoMode: boolean;
  isOnline: boolean;
  farmerName: string;
  photoUrl: string;
  onClose: () => void;
  onSaved: (data: SavedProfile) => void;
  onLogout: () => void;
}

interface StoredProfile {
  email?: string;
  phone?: string;
  village?: string;
  district?: string;
  state?: string;
}

const PROFILE_KEY = 'krishak_user_profile';

function readStoredProfile(): StoredProfile {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as StoredProfile) : {};
  } catch {
    return {};
  }
}

/** Downscale + compress an uploaded photo so it fits comfortably in localStorage. */
async function compressImageFile(file: File, maxSize = 320, quality = 0.85): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read-failed'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined') return dataUrl;

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('decode-failed'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

export const UserProfileMenu: React.FC<UserProfileMenuProps> = ({
  open,
  language,
  user,
  isDemoMode,
  isOnline,
  farmerName,
  photoUrl,
  onClose,
  onSaved,
  onLogout,
}) => {
  const hi = language === 'hi';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stored = readStoredProfile();

  const [name, setName] = useState(farmerName);
  const [email, setEmail] = useState(user?.email || stored.email || '');
  const [phone, setPhone] = useState(stored.phone || '');
  const [village, setVillage] = useState(stored.village || '');
  const [district, setDistrict] = useState(stored.district || '');
  const [stateName, setStateName] = useState(stored.state || '');
  const [photo, setPhoto] = useState(photoUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Re-sync editable fields each time the panel opens
  useEffect(() => {
    if (!open) return;
    const fresh = readStoredProfile();
    setName(farmerName);
    setEmail(user?.email || fresh.email || '');
    setPhone(fresh.phone || '');
    setVillage(fresh.village || '');
    setDistrict(fresh.district || '');
    setStateName(fresh.state || '');
    setPhoto(photoUrl);
    setError(null);
    setNotice(null);
  }, [open, farmerName, user, photoUrl]);

  // Escape to close + lock background scroll while open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const initial = (name.trim() || 'K').charAt(0).toUpperCase();

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(hi ? 'कृपया एक इमेज फ़ाइल चुनें।' : 'Please choose an image file.');
      return;
    }
    try {
      const compressed = await compressImageFile(file);
      setPhoto(compressed);
      setError(null);
      setNotice(hi ? 'फ़ोटो अपडेट हो गई — सेव करें।' : 'Photo ready — hit Save to apply.');
    } catch {
      setError(hi ? 'फ़ोटो पढ़ने में समस्या आई।' : 'Could not read that image.');
    }
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError(hi ? 'कृपया अपना नाम दर्ज करें।' : 'Please enter your name.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);

    // Local cache — works for demo mode and as an instant offline copy
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(
        PROFILE_KEY,
        JSON.stringify({ email: email.trim(), phone, village, district, state: stateName })
      );
      if (photo) {
        window.localStorage.setItem('krishak_user_photo', photo);
      } else {
        window.localStorage.removeItem('krishak_user_photo');
      }
    }

    let emailError: string | null = null;

    if (user) {
      try {
        if (user.displayName !== cleanName || (photo && user.photoURL !== photo)) {
          await updateProfile(user, {
            displayName: cleanName,
            ...(photo ? { photoURL: photo } : {}),
          });
        }
      } catch {
        // Non-fatal: local cache still reflects the change
      }

      if (user.emailVerified && isOnline) {
        await updateDoc(doc(db, 'users', user.uid), {
          displayName: cleanName,
          phone,
          village,
          district,
          state: stateName,
          photoURL: photo || '',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      const nextEmail = email.trim();
      if (nextEmail && nextEmail !== user.email) {
        try {
          await updateEmail(user, nextEmail);
        } catch {
          emailError = hi
            ? 'ईमेल बदलने के लिए दोबारा लॉगिन करना ज़रूरी है। बाकी विवरण सेव हो गए।'
            : 'Changing email needs a recent login. Everything else was saved.';
        }
      }
    }

    onSaved({ name: cleanName, photoUrl: photo });
    setBusy(false);

    if (emailError) {
      setError(emailError);
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-3 pb-6 pt-16 sm:items-center sm:p-6">
      <div
        className="absolute inset-0 bg-[color:var(--kr-royal-forest)]/45 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={hi ? 'उपयोगकर्ता प्रोफ़ाइल' : 'User Profile'}
        className="kr-panel-in relative w-full max-w-lg max-h-[calc(100vh-5rem)] overflow-y-auto no-scrollbar rounded-3xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface)] shadow-[var(--kr-shadow-lg)]"
      >
        {/* Header banner */}
        <div className="relative h-28 overflow-hidden bg-[linear-gradient(135deg,var(--kr-royal-forest),var(--kr-royal-forest)_45%,var(--kr-deep-emerald))]">
          <div className="absolute -right-8 -top-10 h-40 w-40 rounded-full bg-[color:var(--kr-fresh-lime)]/20 blur-2xl" />
          <div className="absolute bottom-0 left-6 h-24 w-24 rounded-full bg-[color:var(--kr-metallic-gold)]/20 blur-2xl" />
          <button
            type="button"
            onClick={onClose}
            aria-label={hi ? 'बंद करें' : 'Close'}
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white transition-colors hover:bg-white/30"
          >
            <X className="w-4 h-4" />
          </button>
          <p className="absolute bottom-3 left-6 text-[11px] font-bold uppercase tracking-[0.2em] text-[color:var(--kr-fresh-lime)]">
            {hi ? 'प्रोफ़ाइल विवरण' : 'PROFILE DETAILS'}
          </p>
        </div>

        {/* Avatar */}
        <div className="-mt-12 px-6">
          <div className="flex items-end gap-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="kr-avatar-btn group h-24 w-24 shrink-0"
              aria-label={hi ? 'फ़ोटो बदलें' : 'Change photo'}
            >
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border-4 border-white bg-[color:var(--kr-surface-ivory)] shadow-lg">
                {photo ? (
                  <img src={photo} alt={name} className="h-full w-full object-cover" />
                ) : (
                  <span className="font-display text-3xl font-extrabold text-[color:var(--kr-royal-forest)]">
                    {initial}
                  </span>
                )}
              </span>
              <span className="absolute -bottom-1 -right-1 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[color:var(--kr-deep-emerald)] text-white shadow-md">
                <Camera className="w-4 h-4" />
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePickPhoto}
            />
            <div className="min-w-0 pb-2">
              <p className="truncate font-display text-lg font-extrabold text-[color:var(--kr-premium-ink)]">
                {name || farmerName}
              </p>
              <p className="truncate text-xs text-[color:var(--kr-secondary-text)]">
                {email || (isDemoMode ? (hi ? 'डेमो मोड' : 'Demo Mode') : hi ? 'लॉगिन नहीं' : 'Not signed in')}
              </p>
            </div>
          </div>
        </div>

        {/* Form */}
        <div className="space-y-3.5 px-6 pb-6 pt-5">
          {error && (
            <div className="rounded-xl border border-[color:var(--kr-risk-high)]/30 bg-[color:var(--kr-risk-high)]/10 px-3.5 py-2.5 text-xs font-medium text-[color:var(--kr-risk-high)]">
              {error}
            </div>
          )}
          {notice && (
            <div className="flex items-center gap-2 rounded-xl border border-[color:var(--kr-deep-emerald)]/30 bg-[color:var(--kr-deep-emerald)]/10 px-3.5 py-2.5 text-xs font-medium text-[color:var(--kr-deep-emerald)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {notice}
            </div>
          )}

          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[color:var(--kr-premium-ink)]">
              <UserIcon className="h-3.5 w-3.5 text-[color:var(--kr-deep-emerald)]" />
              {hi ? 'पूरा नाम' : 'Full Name'}
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="kr-field"
            />
          </label>

          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[color:var(--kr-premium-ink)]">
              <Mail className="h-3.5 w-3.5 text-[color:var(--kr-deep-emerald)]" />
              Email
            </span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="kr-field"
            />
          </label>

          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[color:var(--kr-premium-ink)]">
              <Phone className="h-3.5 w-3.5 text-[color:var(--kr-deep-emerald)]" />
              {hi ? 'फ़ोन नंबर' : 'Phone Number'}
            </span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91"
              className="kr-field"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[color:var(--kr-premium-ink)]">
                <MapPin className="h-3.5 w-3.5 text-[color:var(--kr-deep-emerald)]" />
                {hi ? 'गाँव' : 'Village'}
              </span>
              <input
                type="text"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className="kr-field"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[color:var(--kr-premium-ink)]">
                {hi ? 'ज़िला' : 'District'}
              </span>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="kr-field"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[color:var(--kr-premium-ink)]">
                {hi ? 'राज्य' : 'State'}
              </span>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="kr-field"
              />
            </label>
          </div>

          {isDemoMode && (
            <p className="flex items-center gap-1.5 text-[11px] text-[color:var(--kr-secondary-text)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[color:var(--kr-deep-emerald)]" />
              {hi
                ? 'डेमो मोड — विवरण इस डिवाइस पर सुरक्षित रहेंगे।'
                : 'Demo Mode — details are saved on this device only.'}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <PremiumButton
              type="button"
              variant="primary"
              size="lg"
              className="flex-1"
              icon={<Sparkles className="h-4 w-4" />}
              disabled={busy}
              loading={busy}
              onClick={handleSave}
            >
              {busy ? (hi ? 'सेव हो रहा है…' : 'Saving…') : hi ? 'बदलाव सेव करें' : 'Save Changes'}
            </PremiumButton>
            <PremiumButton
              type="button"
              variant="secondary"
              size="lg"
              icon={<LogOut className="h-4 w-4" />}
              onClick={onLogout}
            >
              {hi ? 'लॉगआउट' : 'Logout'}
            </PremiumButton>
          </div>

          {user && !user.emailVerified && (
            <p className="text-[11px] text-[color:var(--kr-risk-moderate)]">
              {hi
                ? 'क्लाउड सिंक के लिए ईमेल सत्यापित करें।'
                : 'Verify your email to enable cloud syncing.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
