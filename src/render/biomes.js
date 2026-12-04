/**
 * Atmospheric biome palette definitions & smooth continuous interpolation.
 * Transitions seamlessly as the player progresses from Dawn -> Sunlit Ruins ->
 * Crimson Dusk -> Moonlit Fireflies -> Starlit Cloud Sea.
 */

export const BIOMES = [
  {
    id: 'dawn',
    name: '夜明けの苔庭',
    startMeters: 0,
    skyTop: [122, 168, 179],
    skyMid: [219, 209, 184],
    skyBottom: [246, 217, 178],
    sunColor: [255, 244, 214],
    sunGlow: [255, 214, 148],
    sunY: 0.34,
    sunRadius: 42,
    farHill: [124, 152, 150],
    midHill: [88, 121, 113],
    nearSil: [54, 83, 74],
    fogColor: [238, 226, 200],
    fogAlpha: 0.32,
    groundTop: [88, 142, 95],
    groundHighlight: [130, 180, 114],
    groundBody: [67, 79, 73],
    groundDeep: [41, 49, 46],
    stoneColor: [110, 119, 112],
    stoneHighlight: [164, 172, 157],
    dangerTint: [214, 92, 68],
    lanternGlow: [255, 214, 120],
    ambientParticle: [255, 246, 210],
    starAlpha: 0.0,
    sunbeamAlpha: 0.16,
    nightFactor: 0.0,
  },
  {
    id: 'sunlit',
    name: '陽だまりの古代橋',
    startMeters: 160,
    skyTop: [78, 146, 178],
    skyMid: [158, 205, 212],
    skyBottom: [242, 229, 196],
    sunColor: [255, 250, 228],
    sunGlow: [255, 228, 164],
    sunY: 0.22,
    sunRadius: 36,
    farHill: [116, 156, 158],
    midHill: [84, 124, 116],
    nearSil: [62, 90, 79],
    fogColor: [232, 232, 210],
    fogAlpha: 0.24,
    groundTop: [98, 150, 88],
    groundHighlight: [148, 192, 112],
    groundBody: [114, 96, 80],
    groundDeep: [70, 58, 49],
    stoneColor: [152, 132, 112],
    stoneHighlight: [204, 184, 158],
    dangerTint: [214, 84, 62],
    lanternGlow: [255, 206, 108],
    ambientParticle: [255, 252, 236],
    starAlpha: 0.0,
    sunbeamAlpha: 0.14,
    nightFactor: 0.0,
  },
  {
    id: 'dusk',
    name: '茜空の断崖路',
    startMeters: 340,
    skyTop: [54, 72, 98],
    skyMid: [188, 106, 88],
    skyBottom: [245, 175, 116],
    sunColor: [255, 216, 160],
    sunGlow: [245, 126, 78],
    sunY: 0.48,
    sunRadius: 56,
    farHill: [98, 76, 88],
    midHill: [68, 56, 70],
    nearSil: [43, 38, 49],
    fogColor: [234, 152, 108],
    fogAlpha: 0.28,
    groundTop: [122, 112, 74],
    groundHighlight: [176, 148, 92],
    groundBody: [69, 55, 58],
    groundDeep: [38, 30, 35],
    stoneColor: [104, 86, 88],
    stoneHighlight: [168, 134, 118],
    dangerTint: [238, 96, 66],
    lanternGlow: [255, 194, 94],
    ambientParticle: [255, 206, 140],
    starAlpha: 0.28,
    sunbeamAlpha: 0.12,
    nightFactor: 0.35,
  },
  {
    id: 'moonlit',
    name: '月影の蛍渓谷',
    startMeters: 560,
    skyTop: [18, 36, 48],
    skyMid: [34, 66, 78],
    skyBottom: [64, 112, 118],
    sunColor: [242, 248, 240],
    sunGlow: [152, 214, 212],
    sunY: 0.24,
    sunRadius: 34,
    farHill: [32, 62, 72],
    midHill: [22, 46, 56],
    nearSil: [14, 31, 38],
    fogColor: [96, 156, 158],
    fogAlpha: 0.22,
    groundTop: [54, 114, 104],
    groundHighlight: [92, 174, 156],
    groundBody: [36, 52, 58],
    groundDeep: [18, 28, 33],
    stoneColor: [64, 86, 92],
    stoneHighlight: [118, 154, 158],
    dangerTint: [242, 112, 86],
    lanternGlow: [160, 244, 214],
    ambientParticle: [174, 250, 214],
    starAlpha: 0.85,
    sunbeamAlpha: 0.08,
    nightFactor: 0.88,
  },
  {
    id: 'starlit',
    name: '星降る雲海',
    startMeters: 840,
    skyTop: [14, 25, 42],
    skyMid: [28, 56, 78],
    skyBottom: [84, 134, 140],
    sunColor: [252, 245, 224],
    sunGlow: [198, 232, 224],
    sunY: 0.20,
    sunRadius: 38,
    farHill: [34, 58, 76],
    midHill: [23, 42, 58],
    nearSil: [16, 28, 42],
    fogColor: [142, 196, 198],
    fogAlpha: 0.25,
    groundTop: [72, 136, 128],
    groundHighlight: [132, 206, 190],
    groundBody: [42, 56, 68],
    groundDeep: [20, 29, 38],
    stoneColor: [78, 98, 112],
    stoneHighlight: [154, 184, 196],
    dangerTint: [250, 124, 92],
    lanternGlow: [255, 226, 134],
    ambientParticle: [248, 238, 184],
    starAlpha: 1.0,
    sunbeamAlpha: 0.10,
    nightFactor: 0.95,
  },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpRGB(c1, c2, t) {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

export function rgb(c, a = 1) {
  return a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

/**
 * Computes smoothly blended biome colors & lighting parameters for any distance in meters.
 * Loops gently back to Dawn after 1200m so endless runs stay visually alive forever!
 */
export function sampleBiome(distanceMeters) {
  const cycleLength = 1220;
  const m = ((distanceMeters % cycleLength) + cycleLength) % cycleLength;

  let idx = 0;
  for (let i = 0; i < BIOMES.length; i++) {
    if (m >= BIOMES[i].startMeters) idx = i;
  }

  const current = BIOMES[idx];
  const next = BIOMES[(idx + 1) % BIOMES.length];
  const nextStart = idx + 1 < BIOMES.length ? next.startMeters : cycleLength;
  const blendWindow = 70; // Smooth 70-meter atmospheric transition
  const distToNext = nextStart - m;

  let t = 0;
  if (distToNext < blendWindow) {
    t = smoothstep(1 - distToNext / blendWindow);
  }

  return {
    name: t > 0.55 ? next.name : current.name,
    id: t > 0.55 ? next.id : current.id,
    skyTop: lerpRGB(current.skyTop, next.skyTop, t),
    skyMid: lerpRGB(current.skyMid, next.skyMid, t),
    skyBottom: lerpRGB(current.skyBottom, next.skyBottom, t),
    sunColor: lerpRGB(current.sunColor, next.sunColor, t),
    sunGlow: lerpRGB(current.sunGlow, next.sunGlow, t),
    sunY: lerp(current.sunY, next.sunY, t),
    sunRadius: lerp(current.sunRadius, next.sunRadius, t),
    farHill: lerpRGB(current.farHill, next.farHill, t),
    midHill: lerpRGB(current.midHill, next.midHill, t),
    nearSil: lerpRGB(current.nearSil, next.nearSil, t),
    fogColor: lerpRGB(current.fogColor, next.fogColor, t),
    fogAlpha: lerp(current.fogAlpha, next.fogAlpha, t),
    groundTop: lerpRGB(current.groundTop, next.groundTop, t),
    groundHighlight: lerpRGB(current.groundHighlight, next.groundHighlight, t),
    groundBody: lerpRGB(current.groundBody, next.groundBody, t),
    groundDeep: lerpRGB(current.groundDeep, next.groundDeep, t),
    stoneColor: lerpRGB(current.stoneColor, next.stoneColor, t),
    stoneHighlight: lerpRGB(current.stoneHighlight, next.stoneHighlight, t),
    dangerTint: lerpRGB(current.dangerTint, next.dangerTint, t),
    lanternGlow: lerpRGB(current.lanternGlow, next.lanternGlow, t),
    ambientParticle: lerpRGB(current.ambientParticle, next.ambientParticle, t),
    starAlpha: lerp(current.starAlpha, next.starAlpha, t),
    sunbeamAlpha: lerp(current.sunbeamAlpha, next.sunbeamAlpha, t),
    nightFactor: lerp(current.nightFactor, next.nightFactor, t),
  };
}
