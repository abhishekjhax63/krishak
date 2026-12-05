/**
 * Shared visual assets for the KRISHAK marketing surface.
 *
 * The original Lovable project shipped its photography as CDN pointers
 * (`*.webp.asset.json`) served from the Lovable preview host. Those binaries are
 * auth-gated (the host answers 401) and are therefore not resolvable offline, so
 * each slot currently resolves to the project's own agricultural photography.
 *
 * The original asset names are preserved below, so replacing the stand-ins with
 * the real files is a pure file drop — no code change is required.
 *
 *   krishak-landscape.webp  ->  LANDSCAPE  (hero valley, used twice with masks)
 *   land.webp               ->  LAND
 *   crop.webp               ->  CROP
 *   weather.webp            ->  WEATHER
 *   soft-clouds.webp        ->  CLOUD      (hero + section-transition clouds)
 */
export const LANDSCAPE = '/src/assets/images/hero_landscape.jpg';
export const LAND = '/src/assets/images/land_aerial.jpg';
export const CROP = '/src/assets/images/feat_crop_intelligence.jpg';
export const WEATHER = '/src/assets/images/feat_live_weather.jpg';
export const CLOUD = '/src/assets/images/cloud_puff.webp';
