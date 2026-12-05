import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Layers, MapPin, Plus, Satellite } from 'lucide-react';
import type { FarmRecord, ObservationRecord, SavedScenarioRecord } from '../services/demoData';
import type { LiveWeatherData } from '../services/weatherService';
import type { RiskAssessmentResult } from '../utils/riskEngine';
import {
  Chip,
  DataSourceLabel,
  EmptyState,
  PremiumButton,
  PremiumCard,
  PremiumInput,
  SectionHeader,
} from './ui';

interface DigitalTwinViewProps {
  activeFarm: FarmRecord;
  language: 'en' | 'hi';
  weather: LiveWeatherData | null;
  risk: RiskAssessmentResult | null;
  observations: ObservationRecord[];
  scenarios: SavedScenarioRecord[];
  onAddObservation: (obs: ObservationRecord) => Promise<void>;
}

export const DigitalTwinView: React.FC<DigitalTwinViewProps> = ({
  activeFarm,
  language,
  weather,
  risk,
  observations,
  scenarios,
  onAddObservation,
}) => {
  const { t } = useTranslation();
  const hi = language === 'hi';
  const [note, setNote] = useState('');
  const [stage, setStage] = useState(activeFarm.cropStage);

  // Keep the crop-stage field in sync with the farm context engine: switching
  // the active field must never leave a previous field's stage selected.
  useEffect(() => {
    setStage(activeFarm.cropStage);
  }, [activeFarm.id, activeFarm.cropStage]);

  const handleSubmitObs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    await onAddObservation({
      id: `obs-${Date.now()}`,
      farmId: activeFarm.id,
      cropType: activeFarm.cropType,
      stage,
      note: note.trim(),
      createdAt: new Date().toISOString(),
    });
    setNote('');
  };

  const farmObservations = observations.filter((o) => o.farmId === activeFarm.id);
  const savedModels = scenarios.filter((s) => s.farmId === activeFarm.id).length;

  return (
    <div className="kr-module-enter space-y-5">
      <SectionHeader
        icon={<Layers className="size-5" />}
        title={t('twin.title')}
        subtitle={t('twin.subtitle')}
        action={
          <Chip tone="gold" dot="var(--kr-metallic-gold)">
            {activeFarm.farmName}
          </Chip>
        }
      />

      {/* Top: aerial reference + twin summary */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="kr-card relative overflow-hidden p-0">
            <div className="relative overflow-hidden" style={{ aspectRatio: '4 / 3' }}>
              <img
                src="/src/assets/images/digital_twin_aerial_1795356357819.jpg"
                alt={hi ? 'डिजिटल ट्विन हवाई दृश्य' : 'Digital Twin aerial plot view'}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="size-full object-cover transition-transform duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.06]"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[color:var(--kr-royal-forest)] via-[color:var(--kr-royal-forest)]/40 to-transparent" />
              <div className="absolute left-3 top-3">
                <Chip tone="lime">
                  {hi ? 'हवाई संदर्भ दृश्य' : 'Aerial reference'}
                </Chip>
              </div>
              <div className="absolute inset-x-0 bottom-0 p-4">
                <p className="kr-caption text-[color:var(--kr-fresh-lime)]">
                  {activeFarm.village}, {activeFarm.district}
                </p>
                <h3 className="kr-h3 text-shadow-hero mt-0.5 text-white">{activeFarm.farmName}</h3>
                <p className="mt-1 text-xs font-semibold text-white/90">
                  {hi
                    ? `यह ${activeFarm.farmerName} का प्लॉट है`
                    : `Plot owner: ${activeFarm.farmerName}`}
                </p>
              </div>
            </div>
            <div className="space-y-2 p-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="kr-caption">{hi ? 'क्षेत्र' : 'Area'}</span>
                  <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                    {activeFarm.areaHectares} ha
                  </p>
                </div>
                <div>
                  <span className="kr-caption">{hi ? 'सीमा शीर्ष' : 'Boundary vertices'}</span>
                  <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                    {activeFarm.boundaryPoints.length}
                  </p>
                </div>
                <div className="col-span-2">
                  <span className="kr-caption">{hi ? 'केंद्र निर्देशांक' : 'Centre coordinates'}</span>
                  <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                    {activeFarm.centerLat.toFixed(4)}, {activeFarm.centerLng.toFixed(4)}
                  </p>
                </div>
              </div>
              <DataSourceLabel
                source={
                  hi
                    ? 'हवाई संदर्भ — लाइव सैटेलाइट फ़ीड नहीं'
                    : 'Aerial reference — not a live satellite feed'
                }
                estimated
              />
            </div>
          </div>
        </div>

        <PremiumCard className="lg:col-span-7 kr-rise-in">
          <SectionHeader
            icon={<Satellite className="size-5" />}
            title={t('twin.satelliteTitle')}
            subtitle={t('twin.satelliteHonest')}
            action={<Chip tone="gold">{hi ? 'स्थिति: अनकॉन्फ़िगर' : 'Status: unconfigured'}</Chip>}
          />

          <div className="grid grid-cols-2 gap-3 border-t border-[color:var(--kr-soft-border)] pt-4 text-xs sm:grid-cols-3">
            <div>
              <span className="kr-caption">{hi ? 'नवीनतम मौसम स्नैपशॉट' : 'Latest weather snapshot'}</span>
              <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                {weather ? `${weather.currentTempC}°C / ${weather.humidityPct}%` : hi ? 'लंबित' : 'Pending'}
              </p>
            </div>
            <div>
              <span className="kr-caption">{hi ? 'ह्यूरिस्टिक जोखिम सूचकांक' : 'Heuristic risk index'}</span>
              <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                {risk ? `${risk.riskIndex}/100 · ${risk.riskCategory}` : hi ? 'लंबित' : 'Pending'}
              </p>
            </div>
            <div>
              <span className="kr-caption">{hi ? 'सहेजे वित्तीय मॉडल' : 'Saved financial models'}</span>
              <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">{savedModels}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-[color:var(--kr-surface-sunken)] px-3 py-2 text-[0.72rem] font-semibold text-[color:var(--kr-secondary-text)]">
            <MapPin className="size-3.5 text-[color:var(--kr-deep-emerald)]" />
            {hi
              ? 'यह ट्विन केवल आपके दर्ज किए गए अवलोकन और लाइव मौसम से बनाया गया है।'
              : 'This twin is built only from your recorded observations and live weather.'}
          </div>
        </PremiumCard>
      </div>

      {/* Bottom: log observation + timeline */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <PremiumCard as="section" className="lg:col-span-5 kr-rise-in">
          <SectionHeader icon={<Plus className="size-5" />} title={t('twin.addObservation')} />
          <form onSubmit={handleSubmitObs} className="space-y-4">
            <PremiumInput
              id="obs-stage"
              label={t('farms.cropStage')}
              value={stage}
              onChange={(e) => setStage(e.target.value)}
            />
            <div>
              <label htmlFor="obs-note" className="kr-label mb-1.5 block">
                {hi ? 'खेत अवलोकन नोट' : 'Field observation note'}
              </label>
              <textarea
                id="obs-note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  hi
                    ? 'जैसे: खेत की मेड़ साफ की गई, मिट्टी में पर्याप्त नमी...'
                    : 'e.g. Cleared eastern bund drainage outlet; moisture uniform...'
                }
                className="kr-field"
              />
            </div>
            <PremiumButton
              type="submit"
              icon={<Plus className="size-4" />}
              disabled={!note.trim()}
              fullWidth
            >
              {t('twin.addObservation')}
            </PremiumButton>
          </form>
        </PremiumCard>

        <PremiumCard as="section" className="lg:col-span-7 kr-rise-in">
          <SectionHeader
            icon={<Layers className="size-5" />}
            title={hi ? 'फसल अवलोकन समयरेखा' : 'Digital Twin observation timeline'}
            action={
              <Chip tone="emerald">
                {farmObservations.length} {hi ? 'प्रविष्टियाँ' : 'entries'}
              </Chip>
            }
          />
          {farmObservations.length === 0 ? (
            <EmptyState
              icon={<Plus className="size-6" />}
              title={hi ? 'अभी कोई अवलोकन नहीं' : 'No observations yet'}
              description={
                hi
                  ? 'बाईं ओर से अपना पहला खेत अवलोकन दर्ज करें।'
                  : 'Log your first field observation on the left to build the timeline.'
              }
            />
          ) : (
            <div className="kr-stagger divide-y divide-[color:var(--kr-soft-border)]">
              {farmObservations.map((obs) => (
                <div key={obs.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-bold text-[color:var(--kr-premium-ink)]">{obs.stage}</span>
                    <span className="kr-num text-[color:var(--kr-secondary-text)]">
                      {new Date(obs.createdAt).toLocaleString(hi ? 'hi-IN' : 'en-IN')}
                    </span>
                  </div>
                  <p className="kr-body mt-1 leading-relaxed">{obs.note}</p>
                </div>
              ))}
            </div>
          )}
        </PremiumCard>
      </div>
    </div>
  );
};
