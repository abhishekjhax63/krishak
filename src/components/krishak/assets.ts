/**
 * Shared visual assets for the KRISHAK marketing surface.
 *
 * The reference design ships its photography as auth-gated remote CDN assets
 * that are not resolvable from this project (all URLs 404), so the landing page
 * uses the project's own agricultural photography, served from /src/assets
 * (which the build copies to dist/src/assets).
 */
export const LANDSCAPE = '/src/assets/images/hero_landscape.jpg';
// Layer plates for the cinematic hero — each is a real photographic plate of the
// same valley so the mountain ridges, lighting and atmospheric depth line up:
//   SKY            — the clear blue sky the valley sits under.
//   MOUNTAINS_FAR  — the faint, hazy distant range on the horizon.
//   MOUNTAINS_MID  — the darker midground ridges in front of the haze.
export const SKY = '/src/assets/images/hero_sky.jpg';
export const MOUNTAINS_FAR = '/src/assets/images/hero_mountains_far.jpg';
export const MOUNTAINS_MID = '/src/assets/images/hero_mountains_mid.jpg';
export const LAND = '/src/assets/images/land_aerial.jpg';
export const CROP = '/src/assets/images/feat_crop_intelligence.jpg';
export const WEATHER = '/src/assets/images/feat_live_weather.jpg';
// Realistic cumulus cloud isolated on pure black, with a black-to-transparent
// alpha matte derived from luminance. The core stays opaque so it reads as a
// real cloud (not fog); it is placed only as small clusters in the hero corners.
export const CLOUD = '/src/assets/images/cloud_puff.webp';
