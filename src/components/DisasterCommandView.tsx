import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Calculator, Download, Loader2 } from 'lucide-react';
import {
  SIMULATED_DISASTER_VILLAGES,
  SIMULATED_RESOURCE_INVENTORY,
} from '../services/demoData';
import type { ResourceOptimizationResult } from '../utils/resourceOptimizer';

interface DisasterCommandViewProps {
  language: 'en' | 'hi';
  highlightHighRisk?: boolean;
}

export const DisasterCommandView: React.FC<DisasterCommandViewProps> = ({
  language,
  highlightHighRisk = false,
}) => {
  const { t } = useTranslation();
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletRef = useRef<L.Map | null>(null);

  const [selectedDistrict, setSelectedDistrict] = useState('Patna (Bihar)');
  const [hazardFilter, setHazardFilter] = useState<'ALL' | 'HIGH_RISK'>(
    highlightHighRisk ? 'HIGH_RISK' : 'ALL'
  );
  const [budgetLimit, setBudgetLimit] = useState(280000);
  const [optResult, setOptResult] = useState<ResourceOptimizationResult | null>(null);
  const [loadingOpt, setLoadingOpt] = useState(false);

  const visibleVillages =
    hazardFilter === 'HIGH_RISK'
      ? SIMULATED_DISASTER_VILLAGES.filter((v) => v.riskScore >= 70)
      : SIMULATED_DISASTER_VILLAGES;

  useEffect(() => {
    if (highlightHighRisk) setHazardFilter('HIGH_RISK');
  }, [highlightHighRisk]);

  useEffect(() => {
    if (!mapRef.current || leafletRef.current) return;
    const map = L.map(mapRef.current, {
      center: [25.52, 84.92],
      zoom: 10,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    leafletRef.current = map;

    return () => {
      map.remove();
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = leafletRef.current;
    if (!map) return;

    // Clear existing circle markers
    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker) {
        map.removeLayer(layer);
      }
    });

    visibleVillages.forEach((v) => {
      const color = v.riskScore >= 80 ? '#DC2626' : v.riskScore >= 60 ? '#c08b57' : '#16834a';
      L.circleMarker([v.lat, v.lng], {
        radius: Math.max(10, Math.min(24, v.cropAreaHa / 20)),
        color,
        fillColor: color,
        fillOpacity: 0.4,
        weight: 2,
      })
        .bindPopup(
          `<strong>${v.villageName}</strong><br/>Simulated Risk: ${v.riskScore}/100<br/>Area: ${v.cropAreaHa} ha<br/>${v.floodDepthLabel}`
        )
        .addTo(map);
    });
  }, [visibleVillages]);

  const handleRunOptimizer = async () => {
    setLoadingOpt(true);
    try {
      const res = await fetch('/api/optimize-resources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          villages: visibleVillages,
          resources: SIMULATED_RESOURCE_INVENTORY,
          budgetLimit,
        }),
      });
      const data = await res.json();
      setOptResult(data);
    } finally {
      setLoadingOpt(false);
    }
  };

  const handleDownloadCsv = () => {
    if (!optResult) return;
    const headers = ['Village', 'Resource', 'Units', 'Cost_INR', 'Protected_Ha', 'Priority_Score'];
    const rows = optResult.allocations.map((a) => [
      `"${a.villageName}"`,
      `"${a.resourceType}"`,
      a.unitsAllocated,
      a.costIncurred,
      a.protectedAreaHa,
      a.priorityScore,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'KRISHAK_Simulated_Resource_Allocation.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#103c2d]">{t('disaster.title')}</h1>
          <p className="text-xs text-[#111a15]/70 mt-1">{t('disaster.subtitle')}</p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="District selector"
            value={selectedDistrict}
            onChange={(e) => setSelectedDistrict(e.target.value)}
            className="rounded-xl border border-[#103c2d]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#103c2d] min-h-[40px]"
          >
            <option value="Patna (Bihar)">Patna (Bihar — Simulated)</option>
          </select>

          <button
            type="button"
            onClick={() =>
              setHazardFilter((prev) => (prev === 'ALL' ? 'HIGH_RISK' : 'ALL'))
            }
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold border min-h-[40px] ${
              hazardFilter === 'HIGH_RISK'
                ? 'bg-red-700 text-white border-red-700'
                : 'bg-white text-[#103c2d] border-[#103c2d]/20'
            }`}
          >
            {hazardFilter === 'HIGH_RISK'
              ? language === 'hi'
                ? 'उच्च जोखिम (≥70) फ़िल्टर चालू'
                : 'High-Risk Only (≥70)'
              : language === 'hi'
              ? 'सभी गाँव दिखाएं'
              : 'Show All Villages'}
          </button>
        </div>
      </div>

      {/* Explicit Simulated Scenario Banner */}
      <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <span>{t('disaster.simulatedNotice')}</span>
      </div>

      {/* Map + Village Exposure Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-3xl bg-white border border-[#103c2d]/10 overflow-hidden">
          <div ref={mapRef} className="w-full h-[360px]" />
        </div>

        <div className="lg:col-span-5 rounded-3xl bg-white border border-[#103c2d]/10 p-5 space-y-3">
          <h2 className="text-base font-bold text-[#103c2d]">
            {language === 'hi' ? 'गाँव जोखिम तालिका (सिम्युलेटेड)' : 'Village Exposure Ranking (Simulated)'}
          </h2>
          <div className="divide-y divide-[#103c2d]/10">
            {visibleVillages.map((v) => (
              <div key={v.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-[#103c2d]">{v.villageName}</p>
                  <p className="text-[#111a15]/65">
                    {v.primaryHazard} · {v.floodDepthLabel}
                  </p>
                </div>
                <div className="text-right font-mono-tabular shrink-0">
                  <p className="font-bold text-[#103c2d]">{v.riskScore}/100</p>
                  <p className="text-[#111a15]/65">{v.cropAreaHa} ha</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Resource Inventory & Deterministic Optimizer */}
      <section className="rounded-3xl bg-white border border-[#103c2d]/10 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#103c2d]">
              {language === 'hi' ? 'जिला आपातकालीन संसाधन आवंटन' : 'District Emergency Resource Allocator'}
            </h2>
            <p className="text-xs text-[#111a15]/70">
              {language === 'hi'
                ? 'नियमित स्टॉक और बजट सीमा के भीतर गणितीय प्राथमिकता आवंटन'
                : 'Deterministic server-side constrained solver (never LLM-guessed allocations)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-[#103c2d] flex items-center gap-2">
              {t('disaster.budgetLabel')}:
              <input
                type="number"
                step={10000}
                value={budgetLimit}
                onChange={(e) => setBudgetLimit(Number(e.target.value) || 0)}
                className="w-32 rounded-xl border border-[#103c2d]/20 px-3 py-2 text-xs font-mono-tabular"
              />
            </label>
            <button
              type="button"
              disabled={loadingOpt}
              onClick={handleRunOptimizer}
              className="btn-shine inline-flex items-center gap-2 rounded-2xl bg-[#103c2d] px-5 py-2.5 text-xs font-bold text-[#c7f17b] hover:bg-[#16834a] hover:text-white min-h-[42px]"
            >
              {loadingOpt ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calculator className="w-4 h-4" />}
              {t('disaster.runOptimizer')}
            </button>
          </div>
        </div>

        {/* Available Inventory Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {SIMULATED_RESOURCE_INVENTORY.map((item) => (
            <div key={item.id} className="rounded-2xl bg-[#f5f7f2] p-3.5 border border-[#103c2d]/10 text-xs">
              <p className="font-bold text-[#103c2d]">{item.resourceType}</p>
              <p className="mt-1 font-mono-tabular text-[#111a15]/75">
                Stock: {item.availableQuantity} {item.unit}s · ₹{item.costPerUnit.toLocaleString('en-IN')}/{item.unit}
              </p>
              <p className="text-[11px] text-[#16834a] mt-0.5 font-mono-tabular">
                Covers ~{item.hectaresCoveredPerUnit} ha/{item.unit}
              </p>
            </div>
          ))}
        </div>

        {optResult && (
          <div className="space-y-4 pt-2 border-t border-[#103c2d]/10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-6 text-xs">
                <div>
                  <span className="text-[#111a15]/60">Allocated Cost</span>
                  <p className="text-base font-extrabold font-mono-tabular text-[#103c2d]">
                    ₹{optResult.totalAllocatedCost.toLocaleString('en-IN')}
                  </p>
                </div>
                <div>
                  <span className="text-[#111a15]/60">Protected Crop Area</span>
                  <p className="text-base font-extrabold font-mono-tabular text-[#16834a]">
                    {optResult.totalProtectedAreaHa} / {optResult.totalAtRiskAreaHa} ha ({optResult.coveragePct}%)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-2 rounded-xl border border-[#103c2d]/20 px-3.5 py-2 text-xs font-semibold text-[#103c2d] hover:bg-[#f5f7f2]"
              >
                <Download className="w-4 h-4" />
                Download Dispatch CSV
              </button>
            </div>

            <div className="rounded-2xl bg-[#f5f7f2] p-4 text-xs space-y-1.5">
              <p className="font-bold text-[#103c2d]">
                {t('disaster.objectiveTitle')} ({optResult.algorithmName})
              </p>
              <p className="font-mono-tabular text-[11px] text-[#111a15]/80">{optResult.objectiveFunction}</p>
              <ul className="list-disc pl-5 text-[11px] text-[#111a15]/75">
                {optResult.constraints.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#103c2d]/10 text-[#111a15]/65">
                    <th className="py-2">Village</th>
                    <th className="py-2">Resource Dispatched</th>
                    <th className="py-2 text-right">Units</th>
                    <th className="py-2 text-right">Cost (₹)</th>
                    <th className="py-2 text-right">Protected Ha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#103c2d]/10 font-mono-tabular">
                  {optResult.allocations.map((a, idx) => (
                    <tr key={`${a.villageId}-${a.resourceId}-${idx}`}>
                      <td className="py-2 font-sans font-semibold text-[#103c2d]">{a.villageName}</td>
                      <td className="py-2 font-sans">{a.resourceType}</td>
                      <td className="py-2 text-right">{a.unitsAllocated}</td>
                      <td className="py-2 text-right">₹{a.costIncurred.toLocaleString('en-IN')}</td>
                      <td className="py-2 text-right font-bold text-[#16834a]">{a.protectedAreaHa} ha</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
