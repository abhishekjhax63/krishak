/**
 * KRISHAK — Real disaster data provider registry (Phase 14)
 *
 * Single source of truth for every external hazard/weather dataset the
 * platform can actually reach. Each entry documents the real source, its
 * licence, native resolution and update cadence so the UI can disclose
 * provenance honestly and never present a coarse model as a precise reading.
 *
 * IMPORTANT: providers marked `available: false` are NOT wired. They are listed
 * with an explicit reason so dependent map layers can show an "unavailable"
 * state instead of fabricating data.
 */

export type ProviderId =
  | 'OPEN_METEO_WEATHER'
  | 'OPEN_METEO_FLOOD'
  | 'OPEN_METEO_ELEVATION'
  | 'OPEN_METEO_SOIL'
  | 'NASA_POWER'
  | 'SOILGRIDS'
  | 'OSM_NOMINATIM'
  | 'OSM_OVERPASS'
  | 'SENTINEL1_FLOOD'
  | 'CWC_FLOOD'
  | 'IMD_WARNINGS';

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  nameHi: string;
  /** The dataset / model behind the numbers (e.g. GloFAS, Copernicus DEM). */
  dataset: string;
  datasetHi: string;
  /** Primary variable(s) exposed to the app. */
  variables: string;
  variablesHi: string;
  sourceUrl: string;
  license: string;
  licenseHi: string;
  /** Native spatial resolution, e.g. "~5 km grid (GloFAS v4)". */
  resolution: string;
  resolutionHi: string;
  /** How often the upstream dataset refreshes. */
  updateFrequency: string;
  updateFrequencyHi: string;
  coverage: string;
  coverageHi: string;
  /** False = not integrated in this build; reasons are required then. */
  available: boolean;
  unavailableReason?: string;
  unavailableReasonHi?: string;
}

export const DISASTER_PROVIDERS: ProviderMeta[] = [
  {
    id: 'OPEN_METEO_WEATHER',
    name: 'Open-Meteo Weather API',
    nameHi: 'ओपन-मीटियो मौसम API',
    dataset: 'Open-Meteo multi-model forecast (ICON/GFS/IFS blend)',
    datasetHi: 'ओपन-मीटियो बहु-मॉडल पूर्वानुमान',
    variables: 'Temperature, rainfall, wind speed, humidity, weather code',
    variablesHi: 'तापमान, वर्षा, पवन-गति, आर्द्रता, मौसम कोड',
    sourceUrl: 'https://open-meteo.com/',
    license: 'CC-BY-4.0',
    licenseHi: 'CC-BY-4.0',
    resolution: '~11 km regional forecast grid',
    resolutionHi: '~11 किमी क्षेत्रीय पूर्वानुमान ग्रिड',
    updateFrequency: 'Hourly refresh',
    updateFrequencyHi: 'प्रति घंटा अद्यतन',
    coverage: 'Global land',
    coverageHi: 'वैश्विक भूभाग',
    available: true,
  },
  {
    id: 'OPEN_METEO_FLOOD',
    name: 'Open-Meteo Flood API',
    nameHi: 'ओपन-मीटियो बाढ़ API',
    dataset: 'GloFAS v4 (Global Flood Awareness System) river discharge',
    datasetHi: 'GloFAS v4 नदी प्रवाह',
    variables: 'River discharge (m³/s): forecast, mean, median, min/max envelope',
    variablesHi: 'नदी प्रवाह (घन मीटर/सेकंड): पूर्वानुमान, औसत, न्यूनतम/अधिकतम',
    sourceUrl: 'https://open-meteo.com/en/docs/flood-api',
    license: 'CC-BY-4.0 (GloFAS / Copernicus EMS)',
    licenseHi: 'CC-BY-4.0 (GloFAS / कोपरनिकस)',
    resolution: '~5 km hydrological grid, routed river network',
    resolutionHi: '~5 किमी जल-विज्ञानीय ग्रिड, नदी नेटवर्क',
    updateFrequency: 'Daily (up to 210-day outlook)',
    updateFrequencyHi: 'प्रतिदिन (210 दिन तक की दृष्टि)',
    coverage: 'Global river network cells',
    coverageHi: 'वैश्विक नदी नेटवर्क कोशिकाएँ',
    available: true,
  },
  {
    id: 'OPEN_METEO_ELEVATION',
    name: 'Open-Meteo Elevation API',
    nameHi: 'ओपन-मीटियो ऊँचाई API',
    dataset: 'Copernicus DEM GLO-90 (90 m)',
    datasetHi: 'कोपरनिकस DEM GLO-90 (90 मीटर)',
    variables: 'Ground elevation above sea level (m)',
    variablesHi: 'समुद्र तल से भूमि ऊँचाई (मीटर)',
    sourceUrl: 'https://open-meteo.com/en/docs/elevation-api',
    license: 'CC-BY-4.0 (Copernicus DEM)',
    licenseHi: 'CC-BY-4.0 (कोपरनिकस DEM)',
    resolution: '90 m digital elevation model',
    resolutionHi: '90 मीटर डिजिटल ऊँचाई मॉडल',
    updateFrequency: 'Static (DEM release updates)',
    updateFrequencyHi: 'स्थिर (नई DEM रिलीज़ पर)',
    coverage: 'Global (60°S–60°N at 90 m)',
    coverageHi: 'वैश्विक (60°S–60°N, 90 मीटर)',
    available: true,
  },
  {
    id: 'OPEN_METEO_SOIL',
    name: 'Open-Meteo Soil Variables',
    nameHi: 'ओपन-मीटियो मृदा चर',
    dataset: 'Open-Meteo land-surface model (soil moisture + ET₀)',
    datasetHi: 'ओपन-मीटियो भूमि-सतह मॉडल',
    variables: 'Soil moisture 0–7 cm & 7–28 cm, soil temperature, reference evapotranspiration (ET₀)',
    variablesHi: 'मृदा आर्द्रता 0–7 सेमी व 7–28 सेमी, मृदा तापमान, संदर्भ वाष्पोत्सर्जन',
    sourceUrl: 'https://open-meteo.com/en/docs',
    license: 'CC-BY-4.0',
    licenseHi: 'CC-BY-4.0',
    resolution: '~11 km modelled grid cell',
    resolutionHi: '~11 किमी मॉडल ग्रिड सेल',
    updateFrequency: 'Hourly refresh',
    updateFrequencyHi: 'प्रति घंटा अद्यतन',
    coverage: 'Global land',
    coverageHi: 'वैश्विक भूभाग',
    available: true,
  },
  {
    id: 'NASA_POWER',
    name: 'NASA POWER (Prediction Of Worldwide Energy Resources)',
    nameHi: 'नासा POWER',
    dataset: 'NASA POWER / MERRA-2 reanalysis & satellite-derived meteorology',
    datasetHi: 'नासा POWER / MERRA-2 पुनर्विश्लेषण',
    variables: 'Daily precipitation (PRECTOTCORR), surface soil wetness (GWETTOP), air temperature (T2M)',
    variablesHi: 'दैनिक वर्षा, सतह मृदा आर्द्रता, वायु तापमान',
    sourceUrl: 'https://power.larc.nasa.gov/',
    license: 'Public domain (NASA)',
    licenseHi: 'सार्वजनिक (नासा)',
    resolution: '0.5° × 0.625° (~50–60 km) reanalysis',
    resolutionHi: '0.5° × 0.625° (~50–60 किमी) पुनर्विश्लेषण',
    updateFrequency: 'Daily (2–3 day latency)',
    updateFrequencyHi: 'प्रतिदिन (2–3 दिन विलंब)',
    coverage: 'Global land',
    coverageHi: 'वैश्विक भूभाग',
    available: true,
  },
  {
    id: 'SOILGRIDS',
    name: 'ISRIC SoilGrids (WMS)',
    nameHi: 'ISRIC सॉइलग्रिड्स (WMS)',
    dataset: 'ISRIC SoilGrids 250 m global soil property maps',
    datasetHi: 'ISRIC सॉइलग्रिड्स 250 मीटर वैश्विक मृदा मानचित्र',
    variables: 'Clay / sand / silt fraction, organic carbon, bulk density (raster tiles)',
    variablesHi: 'मृत्तिका/बालू/गाद, कार्बनिक कार्बन, थोक घनत्व (रैस्टर टाइल)',
    sourceUrl: 'https://soilgrids.org/',
    license: 'CC-BY-4.0 (ISRIC)',
    licenseHi: 'CC-BY-4.0 (ISRIC)',
    resolution: '250 m raster',
    resolutionHi: '250 मीटर रैस्टर',
    updateFrequency: 'Periodic (SoilGrids 2.0 release)',
    updateFrequencyHi: 'आवधिक (SoilGrids 2.0 रिलीज़)',
    coverage: 'Global land',
    coverageHi: 'वैश्विक भूभाग',
    available: true,
  },
  {
    id: 'OSM_NOMINATIM',
    name: 'OpenStreetMap Nominatim',
    nameHi: 'ओपनस्ट्रीटमैप नोमिनाटिम',
    dataset: 'OpenStreetMap geocoding',
    datasetHi: 'ओपनस्ट्रीटमैप जियोकोडिंग',
    variables: 'Place names, village / district / state reverse & forward geocoding',
    variablesHi: 'स्थान नाम, गाँव/ज़िला/राज्य जियोकोडिंग',
    sourceUrl: 'https://nominatim.openstreetmap.org/',
    license: 'ODbL (OpenStreetMap)',
    licenseHi: 'ODbL (ओपनस्ट्रीटमैप)',
    resolution: 'Address / place point',
    resolutionHi: 'पता / स्थान बिंदु',
    updateFrequency: 'Continuously updated map data',
    updateFrequencyHi: 'सतत अद्यतन मानचित्र डेटा',
    coverage: 'Global',
    coverageHi: 'वैश्विक',
    available: true,
  },
  {
    id: 'OSM_OVERPASS',
    name: 'OpenStreetMap Overpass API',
    nameHi: 'ओपनस्ट्रीटमैप ओवरपास API',
    dataset: 'OpenStreetMap farmland polygons',
    datasetHi: 'ओपनस्ट्रीटमैप कृषि भूखंड बहुभुज',
    variables: 'Mapped agricultural landuse polygons near a location (candidate boundaries)',
    variablesHi: 'किसी स्थान के निकट मैप किए गए कृषि भूखंड बहुभुज',
    sourceUrl: 'https://overpass-api.de/',
    license: 'ODbL (OpenStreetMap)',
    licenseHi: 'ODbL (ओपनस्ट्रीटमैप)',
    resolution: 'Community-mapped vector polygons',
    resolutionHi: 'समुदाय-मैप किए गए वेक्टर बहुभुज',
    updateFrequency: 'Continuously updated',
    updateFrequencyHi: 'सतत अद्यतन',
    coverage: 'Global (village coverage varies)',
    coverageHi: 'वैश्विक (ग्रामीण कवरेज भिन्न)',
    available: true,
  },
  {
    id: 'SENTINEL1_FLOOD',
    name: 'Copernicus Sentinel-1 Flood Observations',
    nameHi: 'कोपरनिकस सेंटिनल-1 बाढ़ अवलोकन',
    dataset: 'Sentinel-1 SAR + Copernicus EMS rapid mapping',
    datasetHi: 'सेंटिनल-1 SAR + कोपरनिकस EMS',
    variables: 'Observed flood extent polygons',
    variablesHi: 'अवलोकित बाढ़ विस्तार बहुभुज',
    sourceUrl: 'https://dataspace.copernicus.eu/',
    license: 'Copernicus licence (registration required)',
    licenseHi: 'कोपरनिकस लाइसेंस (पंजीकरण आवश्यक)',
    resolution: '10–20 m SAR, event-driven mapping',
    resolutionHi: '10–20 मीटर SAR, घटना-आधारित',
    updateFrequency: 'Event-driven (days after a flood)',
    updateFrequencyHi: 'घटना-आधारित (बाढ़ के कई दिन बाद)',
    coverage: 'Selected events only',
    coverageHi: 'केवल चयनित घटनाएँ',
    available: false,
    unavailableReason:
      'Requires authenticated Copernicus Data Space / EMS credentials. No observed-flood polygon service is configured, so this layer stays disabled.',
    unavailableReasonHi:
      'प्रमाणित कोपरनिकस डेटा स्पेस / EMS क्रेडेंशियल आवश्यक। कोई अवलोकित बाढ़ सेवा कॉन्फ़िगर नहीं है, अतः यह परत अक्षम रहती है।',
  },
  {
    id: 'CWC_FLOOD',
    name: 'Central Water Commission (CWC) Flood Forecasts',
    nameHi: 'केंद्रीय जल आयोग (CWC) बाढ़ पूर्वानुमान',
    dataset: 'CWC river-level & inflow forecasts (India)',
    datasetHi: 'CWC नदी-स्तर व प्रवाह पूर्वानुमान (भारत)',
    variables: 'Official station-level flood forecasts and warnings',
    variablesHi: 'आधिकारिक स्टेशन-स्तरीय बाढ़ पूर्वानुमान व चेतावनी',
    sourceUrl: 'https://cwc.gov.in/',
    license: 'Government of India (authorised access)',
    licenseHi: 'भारत सरकार (अधिकृत पहुँच)',
    resolution: 'Gauge-station based',
    resolutionHi: 'गेज-स्टेशन आधारित',
    updateFrequency: 'Multiple times daily during monsoon',
    updateFrequencyHi: 'मानसून में दिन में कई बार',
    coverage: 'Indian river basins',
    coverageHi: 'भारतीय नदी बेसिन',
    available: false,
    unavailableReason:
      'CWC does not expose a public, machine-readable, CORS-enabled forecast API. Wired only when authorised access is granted.',
    unavailableReasonHi:
      'CWC कोई सार्वजनिक, मशीन-पठनीय, CORS-सक्षम पूर्वानुमान API नहीं देता। केवल अधिकृत पहुँच मिलने पर जोड़ा जाएगा।',
  },
  {
    id: 'IMD_WARNINGS',
    name: 'India Meteorological Department (IMD) Warnings',
    nameHi: 'भारत मौसम विज्ञान विभाग (IMD) चेतावनियाँ',
    dataset: 'IMD district nowcast / colour-coded weather warnings',
    datasetHi: 'IMD ज़िला नाउकास्ट / रंग-कोडित चेतावनी',
    variables: 'Official district-level hazard warnings',
    variablesHi: 'आधिकारिक ज़िला-स्तरीय आपदा चेतावनी',
    sourceUrl: 'https://mausam.imd.gov.in/',
    license: 'Government of India (authorised access)',
    licenseHi: 'भारत सरकार (अधिकृत पहुँच)',
    resolution: 'District-level',
    resolutionHi: 'ज़िला-स्तरीय',
    updateFrequency: 'Several times daily',
    updateFrequencyHi: 'दिन में कई बार',
    coverage: 'India districts',
    coverageHi: 'भारत के ज़िले',
    available: false,
    unavailableReason:
      'IMD published warnings are not exposed as a stable public JSON/CORS API. Used only where an authorised feed is provisioned.',
    unavailableReasonHi:
      'IMD चेतावनियाँ स्थिर सार्वजनिक JSON/CORS API के रूप में उपलब्ध नहीं। केवल अधिकृत फ़ीड उपलब्ध होने पर उपयोग।',
  },
];

export const PROVIDER_MAP: Record<ProviderId, ProviderMeta> = DISASTER_PROVIDERS.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<ProviderId, ProviderMeta>
);

export function getProvider(id: ProviderId): ProviderMeta {
  return PROVIDER_MAP[id];
}

export function listProviders(availableOnly = false): ProviderMeta[] {
  return availableOnly ? DISASTER_PROVIDERS.filter((p) => p.available) : DISASTER_PROVIDERS.slice();
}

/* --------------------------------------------------------------------------
   Real endpoint URL builders (shared by the backend adapters so the URL shape
   never drifts between client and server).
   -------------------------------------------------------------------------- */

export function openMeteoFloodUrl(
  lat: number,
  lng: number,
  opts: { forecastDays?: number; pastDays?: number } = {}
): string {
  const forecastDays = Math.min(Math.max(opts.forecastDays ?? 30, 1), 210);
  const pastDays = Math.min(Math.max(opts.pastDays ?? 7, 0), 92);
  const daily =
    'river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min';
  return (
    `https://flood-api.open-meteo.com/v1/flood?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    `&daily=${daily}&past_days=${pastDays}&forecast_days=${forecastDays}&timezone=auto`
  );
}

export function openMeteoElevationUrl(lat: number, lng: number): string {
  return `https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(5)}&longitude=${lng.toFixed(5)}`;
}

export function openMeteoSoilUrl(lat: number, lng: number, forecastDays = 3): string {
  const hourly =
    'soil_moisture_0_to_7cm,soil_moisture_7_to_28cm,soil_temperature_0cm,et0_fao_evapotranspiration,precipitation';
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    `&hourly=${hourly}&forecast_days=${Math.min(Math.max(forecastDays, 1), 7)}&timezone=auto`
  );
}

/** NASA POWER daily point API (no key required). */
export function nasaPowerUrl(lat: number, lng: number, startDate: string, endDate: string): string {
  const params = 'PRECTOTCORR,GWETTOP,T2M,RH2M';
  return (
    `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=${params}` +
    `&community=AG&longitude=${lng.toFixed(4)}&latitude=${lat.toFixed(4)}` +
    `&start=${startDate}&end=${endDate}&format=JSON`
  );
}

/** ISRIC SoilGrids WMS endpoint template (Leaflet WMS layer). */
export const SOILGRIDS_WMS_URL = 'https://maps.isric.org/mapserv?map=/map/{property}.map';

export function formatPowerDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}
