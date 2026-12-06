/**
 * Core game constants, physics tuning, jump resource modes (from GDD),
 * unlockable creature skins, and ranking thresholds for 「あと一歩」.
 */

export const VIRTUAL_HEIGHT = 540;
export const GROUND_Y = 412;
export const PIXELS_PER_METER = 18;

/** Fixed 120Hz simulation timestep for deterministic physics across all refresh rates. */
export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;

export const PHYSICS = {
  // Horizontal speed curve: smooth asymptotic climb so difficulty feels fair & rhythmic
  BASE_SPEED: 256,
  SPEED_GAIN: 122,
  SPEED_SCALE_METERS: 420,

  // "一歩だけジャンプ" vertical physics — asymmetric gravity for crisp takeoff & hang-time
  JUMP_VY: -556,
  AIR_JUMP_VY: -504,
  SPRING_VY: -815,
  GRAVITY_UP: 1520,
  GRAVITY_APEX: 1120,
  GRAVITY_DOWN: 1980,
  APEX_VY_THRESHOLD: 88,
  MAX_FALL_VY: 880,

  // Forgiving feel windows
  COYOTE_TIME: 0.092,       // 92ms grace after running off a ledge
  JUMP_BUFFER: 0.115,       // 115ms input buffer before landing
  LANDING_SQUASH_TIME: 0.14,

  // Player hitbox (intentionally slightly tighter than visual silhouette for fair feel)
  PLAYER_WIDTH: 22,
  PLAYER_HEIGHT: 28,
  PLAYER_VISUAL_R: 16,

  // Razor-thin close-call (ギリギリ回避) detection margins (world units)
  CLOSE_BRINK_DIST: 34,     // Jump within 34u (~130ms) before an obstacle -> ギリギリ!
  PERFECT_BRINK_DIST: 15,   // Jump within 15u (~58ms) before an obstacle -> 神回避!!
  CLOSE_PIT_EDGE_DIST: 22,  // Jump within 22u (~85ms) of pit edge -> ギリギリ!
  PERFECT_PIT_EDGE_DIST: 9, // Jump within 9u or during coyote time -> 崖っぷち神回避!!
  CLOSE_GRAZE_MARGIN: 12,        // Airborne vertical skim within 12u of obstacle -> 紙一重!
  CLOSE_ARCH_GRAZE_MARGIN: 20,   // Clean 1-hop duck under overhead archway (head ~16-18u below beam) -> 紙一重くぐり!
  PERFECT_ARCH_GRAZE_MARGIN: 10, // Razor-thin skim under moving archway -> 完璧くぐり!
  CLOSE_LAND_MARGIN: 13,         // Land within 13u of a pit's far edge -> ギリギリ着地!

  COMBO_WINDOW: 6.8,        // Seconds to maintain close-call combo (counts indefinitely!)
  GAMEOVER_CARD_DELAY: 0.24,// Brief impact beat before Game Over card fades in
  RETRY_LOCK_SECONDS: 0.85, // Guard window so late jump taps never skip Game Over results
};

/**
 * The 4 jump resource rules directly corresponding to the GDD exploration:
 * - hybrid: Flagship recommended synthesis (3 pips + safe-zone refill + slow recovery + ギリギリ +1)
 * - count:  方式A (残り回数制) — 4 pips, no passive recovery, refill at safe shrines + ギリギリ +1
 * - timer:  方式B (時間回復制) — 3 pips, brisk cooldown recovery (1.35s)
 * - zone:   方式C (区間回復制) — 3 pips per sector, only restores at safe zones (pure tactical)
 */
export const RESOURCE_MODES = {
  hybrid: {
    id: 'hybrid',
    name: 'あと一歩（標準）',
    shortName: '標準',
    badge: '推奨',
    maxPips: 3,
    rechargeSeconds: 3.35,
    rechargeInAir: false,
    safeZoneRefill: true,
    closeCallRefund: true,
    description: '3歩制＋安全地帯で全回復＋緩やかな自然回復。ギリギリ回避で+1歩即回復する看板ルール。',
  },
  count: {
    id: 'count',
    name: '方式A：残り回数制',
    shortName: '回数制',
    badge: '企画案A',
    maxPips: 4,
    rechargeSeconds: Infinity,
    rechargeInAir: false,
    safeZoneRefill: true,
    closeCallRefund: true,
    description: '時間回復なし・上限4歩。回復の灯籠とギリギリ回避だけで歩数をやりくりする緊張モード。',
  },
  timer: {
    id: 'timer',
    name: '方式B：時間回復制',
    shortName: '時間回復',
    badge: '企画案B',
    maxPips: 3,
    rechargeSeconds: 1.35,
    rechargeInAir: true,
    safeZoneRefill: true,
    closeCallRefund: false,
    description: '約1.35秒ごとに1歩が自然回復。一定テンポで連続ジャンプのリズムを刻むモード。',
  },
  zone: {
    id: 'zone',
    name: '方式C：区間回復制',
    shortName: '区間回復',
    badge: '企画案C',
    maxPips: 3,
    rechargeSeconds: Infinity,
    rechargeInAir: false,
    safeZoneRefill: true,
    closeCallRefund: false,
    description: '灯籠の間を厳密に3歩だけで突破する詰将棋ハードモード。無駄跳び一切禁止。',
  },
};

export const DEFAULT_MODE_ID = 'hybrid';

/**
 * Unlockable protagonist creature skins earned purely by skill & play milestones.
 */
export const SKINS = [
  {
    id: 'kokemaru',
    name: 'コケまる',
    subtitle: '森の芽の精霊',
    bodyColor: '#FAF5E8',
    bellyColor: '#EDE3CD',
    outlineColor: '#25322C',
    accentColor: '#E55B44', // Scarf / ribbon
    sproutColor: '#56A36A',
    glowColor: '#F5CE62',
    eyeColor: '#1E2823',
    earStyle: 'sprout',
    unlockHint: '最初から解放',
    checkUnlock: () => true,
  },
  {
    id: 'hotarubi',
    name: 'ホタルび',
    subtitle: '灯籠の火の子',
    bodyColor: '#FFF3D1',
    bellyColor: '#FAD98C',
    outlineColor: '#3B2516',
    accentColor: '#F28B30',
    sproutColor: '#FFE47A',
    glowColor: '#FFB347',
    eyeColor: '#2E1A0D',
    earStyle: 'flame',
    unlockHint: '100m 到達 または 累計ギリギリ 5回',
    checkUnlock: (stats) => stats.bestDistance >= 100 || stats.totalCloseCalls >= 5,
  },
  {
    id: 'mizutama',
    name: 'ミズタマ',
    subtitle: '朝露のしずく',
    bodyColor: '#E2F7F6',
    bellyColor: '#B5E6E4',
    outlineColor: '#193B42',
    accentColor: '#3AA6B9',
    sproutColor: '#7BE0D6',
    glowColor: '#8CF0EC',
    eyeColor: '#102B33',
    earStyle: 'drop',
    unlockHint: '250m 到達 または ギリギリ 3連鎖',
    checkUnlock: (stats) => stats.bestDistance >= 250 || stats.maxCombo >= 3,
  },
  {
    id: 'tsukinowa',
    name: 'ツキノワ',
    subtitle: '月影のうさぎ',
    bodyColor: '#27323F',
    bellyColor: '#3D4D61',
    outlineColor: '#111720',
    accentColor: '#E8C468',
    sproutColor: '#F5E9C8',
    glowColor: '#D6E4FF',
    eyeColor: '#FAF4DF',
    earStyle: 'hare',
    unlockHint: '450m 到達 または 累計走行 1500m',
    checkUnlock: (stats) => stats.bestDistance >= 450 || stats.totalDistance >= 1500,
  },
  {
    id: 'akane',
    name: 'アカネ',
    subtitle: '夕映えの小狐',
    bodyColor: '#F6E5D4',
    bellyColor: '#F2C19E',
    outlineColor: '#3B1D1B',
    accentColor: '#D93B3B',
    sproutColor: '#EB6B40',
    glowColor: '#FF9E66',
    eyeColor: '#291212',
    earStyle: 'fox',
    unlockHint: '700m 到達 または 1プレイでギリギリ 12回',
    checkUnlock: (stats) => stats.bestDistance >= 700 || stats.bestRunCloseCalls >= 12,
  },
];

export const RANKS = [
  { minScore: 0, label: '旅立ち', grade: 'C', color: '#8FA89B' },
  { minScore: 600, label: '軽快な一歩', grade: 'B', color: '#5DA682' },
  { minScore: 1600, label: '風読み', grade: 'A', color: '#E8A54B' },
  { minScore: 3200, label: '紙一重の達人', grade: 'S', color: '#E55B44' },
  { minScore: 5500, label: '神一歩', grade: 'SS', color: '#F5C451' },
];

export function getSpeedAtDistance(distanceMeters) {
  return (
    PHYSICS.BASE_SPEED +
    PHYSICS.SPEED_GAIN * (1 - Math.exp(-Math.max(0, distanceMeters) / PHYSICS.SPEED_SCALE_METERS))
  );
}

export function getRankForScore(score) {
  let rank = RANKS[0];
  for (const r of RANKS) {
    if (score >= r.minScore) rank = r;
  }
  return rank;
}

/**
 * Deterministic daily course key, display label (M/D), and 32-bit FNV-1a seed
 * so everyone playing on the same date runs the exact same course & ghost!
 */
export function getDailyCourseInfo(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  let h = 2166136261;
  const salt = `ato-ippo-daily-${key}`;
  for (let i = 0; i < salt.length; i++) {
    h ^= salt.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return {
    key,
    label: `${m}/${d}`,
    seed: (h >>> 0) || 1,
  };
}
