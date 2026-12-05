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

/* Module imagery for the "all features" grid on the landing page.
   One distinct photo per KRISHAK module so every capability is shown. */
export const FEAT_FIND = '/src/assets/images/feat_find_land.jpg';
export const FEAT_SOIL = '/src/assets/images/feat_soil_intelligence.jpg';
export const FEAT_DISASTER = '/src/assets/images/feat_disaster_shield.jpg';
export const FEAT_MARKET = '/src/assets/images/feat_market_intelligence.jpg';
export const FEAT_FINANCE = '/src/assets/images/feat_financial_planning.jpg';
export const FEAT_VOICE = '/src/assets/images/feat_voice_ai.jpg';
export const IMG_CINEMATIC = '/src/assets/images/hero_cinematic_field.jpg';
export const IMG_WHEAT = '/src/assets/images/hero_wheat_harvest_1795356356720.jpg';
export const IMG_PADDY = '/src/assets/images/onboarding_paddy_field_1795356357861.jpg';
export const IMG_DIGITAL_TWIN = '/src/assets/images/digital_twin_aerial_1795356357819.jpg';
export const IMG_CROP_LEAF = '/src/assets/images/crop_care_leaf_1795356357375.jpg';
