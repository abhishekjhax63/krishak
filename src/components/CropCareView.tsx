import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Camera, Check, ScanLine, Sparkles, Upload } from 'lucide-react';
import type { CropScreeningRecord, FarmRecord } from '../services/demoData';
import {
  Chip,
  DataSourceLabel,
  EmptyState,
  PremiumButton,
  PremiumCard,
  PremiumInput,
  SectionHeader,
} from './ui';

interface CropCareViewProps {
  activeFarm: FarmRecord;
  language: 'en' | 'hi';
  geminiConfigured: boolean;
  screenings: CropScreeningRecord[];
  onSaveScreening: (record: CropScreeningRecord) => Promise<void>;
}

export const CropCareView: React.FC<CropCareViewProps> = ({
  activeFarm,
  language,
  geminiConfigured,
  screenings,
  onSaveScreening,
}) => {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [cropType, setCropType] = useState(activeFarm.cropType);
  const [notes, setNotes] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [imageName, setImageName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<CropScreeningRecord | null>(
    screenings[0] ?? null
  );

  // Follow the farm context engine: switching the active field updates the
  // crop being scanned to that field's real recorded crop.
  useEffect(() => {
    setCropType(activeFarm.cropType);
  }, [activeFarm.id, activeFarm.cropType]);

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError(
        language === 'hi'
          ? 'कृपया JPEG, PNG या WebP फसल फोटो चुनें।'
          : 'Please select a JPEG, PNG, or WebP crop image.'
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(
        language === 'hi'
          ? 'छवि का आकार 5 MB से कम होना चाहिए।'
          : 'Image size must be under 5 MB.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setImagePreview(dataUrl);
      setImageBase64(base64);
      setImageMime(file.type);
      setImageName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    if (!imageBase64) {
      setError(
        language === 'hi'
          ? 'कृपया पहले फसल की पत्ती या खेत की फोटो चुनें।'
          : 'Please upload or capture a crop image first.'
      );
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/ai/crop-care', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType: imageMime,
          cropType,
          language,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      const r = data.result ?? {};
      const record: CropScreeningRecord = {
        id: `scr-${Date.now()}`,
        farmId: activeFarm.id,
        cropType,
        imageName: imageName || 'crop-photo.jpg',
        summary: String(r.summary || 'Visual interpretation completed.'),
        visualObservations: Array.isArray(r.visualObservations) ? r.visualObservations : [],
        possibleConditions: Array.isArray(r.possibleConditions) ? r.possibleConditions : [],
        uncertaintyDisclosure: String(
          r.uncertaintyDisclosure ||
            'Conservative visual AI interpretation only; confirm with a local KVK agronomist.'
        ),
        conservativeNextSteps: Array.isArray(r.conservativeNextSteps) ? r.conservativeNextSteps : [],
        whenToConsultExpert: String(
          r.whenToConsultExpert || 'Consult your nearest Krishi Vigyan Kendra if symptoms spread.'
        ),
        modelUsed: String(data.modelUsed || 'gemini-4-hydrogen'),
        createdAt: new Date().toISOString(),
      };

      setLatestResult(record);
      await onSaveScreening(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Crop Care AI request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('cropCare.title')}
        subtitle={t('cropCare.subtitle')}
        icon={<ScanLine className="size-5" />}
      />

      {/* Honest AI capability notice — states what the tool does and does not do. */}
      <PremiumCard tone="ivory" className="kr-rise-in flex items-start gap-3 p-4">
        <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-white text-[color:var(--kr-metallic-gold)] shadow-[var(--kr-shadow-sm)]">
          <AlertCircle className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="kr-label">{t('cropCare.disclaimer')}</p>
          {!geminiConfigured && (
            <p className="mt-1 text-xs font-semibold text-red-700">
              {language === 'hi'
                ? 'GEMINI_API_KEY अभी सेट नहीं है। AI दृश्य विश्लेषण चलाने के लिए Settings > Secrets में कुंजी जोड़ें।'
                : 'GEMINI_API_KEY is not currently configured in Settings > Secrets. AI visual interpretation will remain unavailable until configured.'}
            </p>
          )}
        </div>
      </PremiumCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Capture & input */}
        <PremiumCard as="section" className="space-y-4 p-5 sm:p-6 lg:col-span-5">
          <div className="relative h-56 overflow-hidden rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-sunken)]">
            {imagePreview ? (
              <img
                src={imagePreview}
                alt="Uploaded crop preview"
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center p-6 text-center">
                <div>
                  <img
                    src="/src/assets/images/crop_care_leaf_1795356357375.jpg"
                    alt="Reference healthy crop leaf"
                    referrerPolicy="no-referrer"
                    className="mx-auto mb-3 size-24 rounded-2xl border border-[color:var(--kr-soft-border)] object-cover"
                  />
                  <p className="kr-caption">
                    {language === 'hi'
                      ? 'फोटो अपलोड करें या कैमरे से पत्ती की तस्वीर लें'
                      : 'Upload a crop leaf image or capture from camera'}
                  </p>
                </div>
              </div>
            )}

            {/* Scanning overlay — mounted only while the request is in flight. */}
            {loading && <span className="kr-scan" aria-hidden />}
            {loading && (
              <div className="absolute inset-x-0 bottom-0 z-[4] flex items-center justify-center gap-2 bg-[color:var(--kr-royal-forest)]/82 px-3 py-2 text-[0.72rem] font-semibold text-white backdrop-blur-sm">
                <Sparkles className="size-3.5 animate-pulse text-[color:var(--kr-fresh-lime)]" />
                {language === 'hi'
                  ? 'AI दृश्य निरीक्षण जारी है…'
                  : 'AI visual inspection in progress…'}
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />

          <div className="grid grid-cols-2 gap-3">
            <PremiumButton
              type="button"
              variant="secondary"
              size="sm"
              icon={<Upload className="size-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('cropCare.uploadImage')}
            </PremiumButton>
            <PremiumButton
              type="button"
              variant="secondary"
              size="sm"
              icon={<Camera className="size-4" />}
              onClick={() => cameraInputRef.current?.click()}
            >
              {t('cropCare.cameraCapture')}
            </PremiumButton>
          </div>

          <PremiumInput
            id="cc-crop"
            label={t('farms.cropType')}
            value={cropType}
            onChange={(e) => setCropType(e.target.value)}
          />

          <div>
            <label htmlFor="cc-notes" className="kr-label mb-1.5 block">
              {language === 'hi' ? 'अतिरिक्त लक्षण या टिप्पणियाँ' : 'Field Symptoms / Notes (Optional)'}
            </label>
            <textarea
              id="cc-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                language === 'hi'
                  ? 'उदाहरण: निचली पत्तियों के किनारों पर पीलापन...'
                  : 'e.g., Yellowing along lower leaf margins after recent rain...'
              }
              className="kr-field py-2 leading-relaxed"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <PremiumButton
            type="button"
            size="lg"
            fullWidth
            loading={loading}
            disabled={loading}
            icon={<Sparkles className="size-4" />}
            onClick={handleAnalyze}
          >
            {t('cropCare.analyzeBtn')}
          </PremiumButton>
        </PremiumCard>

        {/* Interpretation output & history */}
        <div className="space-y-5 lg:col-span-7">
          {latestResult ? (
            <PremiumCard className="kr-rise-in space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="kr-h3 flex items-center gap-2">
                    <span className="inline-flex size-6 items-center justify-center rounded-lg bg-[color:var(--kr-deep-emerald)]/12 text-[color:var(--kr-deep-emerald)]">
                      <Check className="size-3.5" />
                    </span>
                    <span className="truncate">{latestResult.imageName}</span>
                  </h3>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <Chip tone="emerald">{latestResult.cropType}</Chip>
                    <Chip tone="gold">
                      {language === 'hi' ? 'निदान नहीं' : 'Non-diagnostic'}
                    </Chip>
                  </div>
                </div>
              </div>

              <p className="kr-body">{latestResult.summary}</p>

              {latestResult.visualObservations.length > 0 && (
                <div>
                  <h4 className="kr-eyebrow mb-1.5">
                    {language === 'hi' ? 'दृश्य अवलोकन' : 'Visual Observations'}
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[color:var(--kr-secondary-text)]">
                    {latestResult.visualObservations.map((v, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[color:var(--kr-deep-emerald)]" />
                        <span>{v}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {latestResult.possibleConditions.length > 0 && (
                <div>
                  <h4 className="kr-eyebrow mb-1.5">
                    {language === 'hi' ? 'संभावित कारण (निदान नहीं)' : 'Possible Conditions (Non-Diagnostic)'}
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[color:var(--kr-secondary-text)]">
                    {latestResult.possibleConditions.map((c, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[color:var(--kr-metallic-gold)]" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {latestResult.conservativeNextSteps.length > 0 && (
                <div className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-4">
                  <h4 className="kr-eyebrow mb-1.5">
                    {language === 'hi' ? 'सुरक्षित अगले कदम' : 'Conservative Next Steps'}
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[color:var(--kr-premium-ink)]">
                    {latestResult.conservativeNextSteps.map((s, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2 border-t border-[color:var(--kr-soft-border)] pt-3">
                <p className="kr-caption">
                  {latestResult.uncertaintyDisclosure} {latestResult.whenToConsultExpert}
                </p>
                <DataSourceLabel
                  source={`${language === 'hi' ? 'AI दृश्य व्याख्या' : 'AI visual interpretation'} · ${latestResult.modelUsed}`}
                  observedAt={new Date(latestResult.createdAt).toLocaleString()}
                  estimated
                />
              </div>
            </PremiumCard>
          ) : (
            <EmptyState
              icon={<Camera className="size-6" />}
              title={
                language === 'hi'
                  ? 'अभी तक कोई छवि विश्लेषण नहीं किया गया है।'
                  : 'No crop image interpretations yet.'
              }
              description={
                language === 'hi'
                  ? 'बाईं ओर से फसल की फोटो अपलोड करें।'
                  : 'Upload or capture a photo on the left to inspect visual crop stress cues.'
              }
            />
          )}

          {/* Screening history */}
          {screenings.length > 0 && (
            <PremiumCard className="p-5 sm:p-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="kr-h3">{t('cropCare.historyTitle')}</h3>
                <Chip>{screenings.length}</Chip>
              </div>
              <div className="divide-y divide-[color:var(--kr-soft-border)]">
                {screenings.map((item) => {
                  const isActive = latestResult?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setLatestResult(item)}
                      data-active={isActive}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-[color:var(--kr-surface-ivory)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[color:var(--kr-premium-ink)]">
                          {item.cropType} · {item.imageName}
                        </p>
                        <p className="kr-caption line-clamp-1">{item.summary}</p>
                      </div>
                      <span className="kr-num shrink-0">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </PremiumCard>
          )}
        </div>
      </div>
    </div>
  );
};
