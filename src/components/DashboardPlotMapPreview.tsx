import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Landmark, Layers, MapPin, Navigation } from 'lucide-react';
import type { FarmRecord } from '../services/demoData';

interface DashboardPlotMapPreviewProps {
  language: 'en' | 'hi';
  activeFarm: FarmRecord;
  onOpenKhataMarker: () => void;
  onOpenFullMap: () => void;
}

export const DashboardPlotMapPreview: React.FC<DashboardPlotMapPreviewProps> = ({
  language,
  activeFarm,
  onOpenKhataMarker,
  onOpenFullMap,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const groupRef = useRef<L.LayerGroup | null>(null);
  const streetRef = useRef<L.TileLayer | null>(null);
  const satRef = useRef<L.TileLayer | null>(null);

  const [layerType, setLayerType] = useState<'satellite' | 'street'>('satellite');

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [activeFarm.centerLat, activeFarm.centerLng],
      zoom: 17,
      zoomControl: true,
    });

    const sat = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Esri World Imagery',
        maxZoom: 18,
      }
    );

    const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });

    sat.addTo(map);
    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    satRef.current = sat;
    streetRef.current = street;
    groupRef.current = group;

    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const sat = satRef.current;
    const street = streetRef.current;
    if (!map || !sat || !street) return;

    if (layerType === 'satellite') {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (!map.hasLayer(sat)) sat.addTo(map);
    } else {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(street)) street.addTo(map);
    }
  }, [layerType]);

  useEffect(() => {
    const map = mapRef.current;
    const group = groupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (activeFarm.boundaryPoints.length >= 3) {
      const poly = L.polygon(
        activeFarm.boundaryPoints.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#c7f17b',
          fillColor: '#16834a',
          fillOpacity: 0.32,
          weight: 3,
        }
      );
      poly.addTo(group);
      try {
        map.fitBounds(poly.getBounds(), { padding: [36, 36], maxZoom: 17 });
      } catch {
        map.setView([activeFarm.centerLat, activeFarm.centerLng], 17);
      }
    } else {
      map.setView([activeFarm.centerLat, activeFarm.centerLng], 17);
    }

    L.circleMarker([activeFarm.centerLat, activeFarm.centerLng], {
      radius: 6,
      color: '#FFFFFF',
      fillColor: '#c08b57',
      fillOpacity: 1,
      weight: 2,
    }).addTo(group);
  }, [
    activeFarm.id,
    activeFarm.centerLat,
    activeFarm.centerLng,
    activeFarm.boundaryPoints,
  ]);

  const hasKhata = Boolean(activeFarm.khataNumber || activeFarm.khesraNumber);

  return (
    <section
      data-testid="dashboard-plot-map-preview"
      className="rounded-3xl bg-white border border-[#103c2d]/10 overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-[#103c2d]/10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#103c2d] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#16834a]" />
            {language === 'hi'
              ? 'सक्रिय प्लॉट का वास्तविक सैटेलाइट मानचित्र'
              : 'Active Land Parcel Satellite Map'}
          </h2>
          <p className="text-xs text-[#111a15]/70 mt-0.5">
            <span className="font-semibold text-[#103c2d]">{activeFarm.farmerName}</span> ·{' '}
            {hasKhata
              ? language === 'hi'
                ? `ख़ाता ${activeFarm.khataNumber || '-'} / खेसरा ${activeFarm.khesraNumber || '-'}`
                : `Khata ${activeFarm.khataNumber || '-'} / Khesra ${activeFarm.khesraNumber || '-'}`
              : activeFarm.farmName}{' '}
            · {activeFarm.village}, {activeFarm.district} ·{' '}
            <span className="font-mono-tabular">
              {activeFarm.areaHectares} ha ({activeFarm.centerLat.toFixed(4)},{' '}
              {activeFarm.centerLng.toFixed(4)})
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLayerType((p) => (p === 'satellite' ? 'street' : 'satellite'))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#103c2d]/20 bg-[#f5f7f2] px-3 py-2 text-xs font-semibold text-[#103c2d] hover:bg-[#edefe9] min-h-[38px]"
          >
            <Layers className="w-3.5 h-3.5" />
            {layerType === 'satellite'
              ? language === 'hi'
                ? 'सड़क दृश्य'
                : 'Street View'
              : language === 'hi'
                ? 'सैटेलाइट दृश्य'
                : 'Satellite View'}
          </button>

          <button
            type="button"
            onClick={onOpenKhataMarker}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#16834a] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#103c2d] transition-colors min-h-[38px]"
          >
            <Landmark className="w-3.5 h-3.5 text-[#c7f17b]" />
            {language === 'hi' ? 'ख़ाता-खेसरा से प्लॉट खोजें' : 'Lookup by Khata/Khesra'}
          </button>

          <button
            type="button"
            onClick={onOpenFullMap}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#103c2d]/20 bg-white px-3 py-2 text-xs font-semibold text-[#103c2d] hover:bg-[#f5f7f2] min-h-[38px]"
          >
            <Navigation className="w-3.5 h-3.5 text-[#16834a]" />
            {language === 'hi' ? 'सीमा संपादित करें' : 'Edit on Map'}
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="w-full h-[230px] sm:h-[265px] bg-[#e9efe9]"
      />
    </section>
  );
};
